//! Raw Windows HID access: enumeration plus a handle that can be read and written concurrently.
//! Reads are never cancelled except at shutdown, so no report can be lost to a timeout.
use std::sync::atomic::{AtomicBool, Ordering};
use windows::core::PCWSTR;
use windows::Win32::Devices::DeviceAndDriverInstallation::*;
use windows::Win32::Devices::HumanInterfaceDevice::*;
use windows::Win32::Foundation::*;
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::System::Threading::*;
use windows::Win32::System::IO::*;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HidInfo {
    pub path: String,
    pub pid: u16,
    pub usage_page: u16,
    pub usage: u16,
    pub in_len: u16,
    pub out_len: u16,
}

/// USB paths say `vid_046d&pid_c541`; Bluetooth ones `vid&02046d_pid&b023` (LE) or `vid&0002046d_pid&b023` (classic).
pub fn is_logitech(path: &str) -> bool {
    let p = path.to_ascii_lowercase();
    p.contains("vid_046d") || p.split("vid&").skip(1).any(|t| t.split(['_', '&', '#']).next().is_some_and(|v| v.ends_with("046d")))
}

/// Product id from a HID path, in either spelling above.
pub fn pid_of(path: &str) -> Option<u16> {
    let p = path.to_ascii_lowercase();
    let i = p.find("pid_").or_else(|| p.find("pid&"))?;
    u16::from_str_radix(p.get(i + 4..i + 8)?, 16).ok()
}

/// Logitech numbers its devices' own Bluetooth identities 0xB000-0xBFFF.
pub fn is_bluetooth(pid: u16) -> bool {
    pid & 0xF000 == 0xB000
}

/// Paths of every present Logitech HID interface. Does not open the devices, so it is cheap to poll.
pub fn list_paths() -> Vec<String> {
    list_paths_where(is_logitech)
}

/// Razer's USB vendor id.
pub fn is_razer(path: &str) -> bool {
    path.to_ascii_lowercase().contains("vid_1532")
}

/// Paths of every present HID interface whose path passes `keep`.
pub fn list_paths_where(keep: fn(&str) -> bool) -> Vec<String> {
    let mut out = Vec::new();
    unsafe {
        let guid = HidD_GetHidGuid();
        let Ok(set) = SetupDiGetClassDevsW(Some(&guid), PCWSTR::null(), None, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE) else {
            return out;
        };
        for i in 0.. {
            let mut iface = SP_DEVICE_INTERFACE_DATA { cbSize: std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32, ..Default::default() };
            if SetupDiEnumDeviceInterfaces(set, None, &guid, i, &mut iface).is_err() {
                break;
            }
            let mut need = 0u32;
            let _ = SetupDiGetDeviceInterfaceDetailW(set, &iface, None, 0, Some(&mut need), None);
            let head = std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>();
            if (need as usize) < head {
                continue;
            }
            let mut buf = vec![0u32; (need as usize).div_ceil(4)];
            let detail = buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
            (*detail).cbSize = head as u32;
            if SetupDiGetDeviceInterfaceDetailW(set, &iface, Some(detail), need, None, None).is_err() {
                continue;
            }
            let off = std::mem::offset_of!(SP_DEVICE_INTERFACE_DETAIL_DATA_W, DevicePath);
            let wide = std::slice::from_raw_parts((buf.as_ptr() as *const u8).add(off) as *const u16, (buf.len() * 4 - off) / 2);
            let len = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
            let path = String::from_utf16_lossy(&wide[..len]);
            if keep(&path) {
                out.push(path);
            }
        }
        let _ = SetupDiDestroyDeviceInfoList(set);
    }
    out.sort();
    out
}

fn open_raw(path: &str, access: u32, flags: FILE_FLAGS_AND_ATTRIBUTES) -> Result<HANDLE, String> {
    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        CreateFileW(PCWSTR(wide.as_ptr()), access, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, flags, None)
            .map_err(|e| format!("open: {e}"))
    }
}

pub fn describe(path: &str) -> Option<HidInfo> {
    let h = open_raw(path, 0, FILE_ATTRIBUTE_NORMAL).ok()?;
    let mut info = None;
    unsafe {
        let mut attrs = HIDD_ATTRIBUTES { Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32, ..Default::default() };
        let mut pre = PHIDP_PREPARSED_DATA::default();
        if HidD_GetAttributes(h, &mut attrs).as_bool() && HidD_GetPreparsedData(h, &mut pre).as_bool() {
            let mut caps = HIDP_CAPS::default();
            if HidP_GetCaps(pre, &mut caps).is_ok() {
                info = Some(HidInfo {
                    path: path.to_string(),
                    pid: attrs.ProductID,
                    usage_page: caps.UsagePage,
                    usage: caps.Usage,
                    in_len: caps.InputReportByteLength,
                    out_len: caps.OutputReportByteLength,
                });
            }
            let _ = HidD_FreePreparsedData(pre);
        }
        let _ = CloseHandle(h);
    }
    info
}

pub struct HidHandle {
    file: HANDLE,
    stop: HANDLE,
    closed: AtomicBool,
    in_len: usize,
    out_len: usize,
}
unsafe impl Send for HidHandle {}
unsafe impl Sync for HidHandle {}

struct Event(HANDLE);
impl Event {
    fn new() -> Result<Self, String> {
        unsafe { CreateEventW(None, true, false, PCWSTR::null()).map(Event).map_err(|e| e.to_string()) }
    }
}
impl Drop for Event {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

impl HidHandle {
    pub fn open(info: &HidInfo) -> Result<Self, String> {
        let file = open_raw(&info.path, (FILE_GENERIC_READ | FILE_GENERIC_WRITE).0, FILE_FLAG_OVERLAPPED)?;
        let stop = match unsafe { CreateEventW(None, true, false, PCWSTR::null()) } {
            Ok(stop) => stop,
            Err(e) => {
                unsafe {
                    let _ = CloseHandle(file);
                }
                return Err(e.to_string());
            }
        };
        Ok(Self { file, stop, closed: AtomicBool::new(false), in_len: info.in_len as usize, out_len: info.out_len as usize })
    }

    /// Blocks until a report arrives. `Ok(None)` means the handle was told to stop.
    pub fn read(&self) -> Result<Option<Vec<u8>>, String> {
        let mut buf = vec![0u8; self.in_len];
        let ev = Event::new()?;
        let mut ov = OVERLAPPED { hEvent: ev.0, ..Default::default() };
        unsafe {
            if ReadFile(self.file, Some(&mut buf), None, Some(&mut ov)).is_err() && GetLastError() != ERROR_IO_PENDING {
                return Err(format!("read: {:?}", GetLastError()));
            }
            let which = WaitForMultipleObjects(&[ev.0, self.stop], false, INFINITE);
            let mut n = 0u32;
            if which != WAIT_OBJECT_0 {
                let _ = CancelIoEx(self.file, Some(&ov));
                let _ = GetOverlappedResult(self.file, &ov, &mut n, true);
                return Ok(None);
            }
            GetOverlappedResult(self.file, &ov, &mut n, true).map_err(|e| format!("read: {e}"))?;
            buf.truncate(n as usize);
            Ok(Some(buf))
        }
    }

    pub fn write(&self, data: &[u8]) -> Result<(), String> {
        let mut buf = vec![0u8; self.out_len.max(data.len())];
        buf[..data.len()].copy_from_slice(data);
        let ev = Event::new()?;
        let mut ov = OVERLAPPED { hEvent: ev.0, ..Default::default() };
        unsafe {
            if WriteFile(self.file, Some(&buf), None, Some(&mut ov)).is_err() && GetLastError() != ERROR_IO_PENDING {
                return Err(format!("write: {:?}", GetLastError()));
            }
            let timed_out = WaitForSingleObject(ev.0, 1000) != WAIT_OBJECT_0;
            if timed_out {
                let _ = CancelIoEx(self.file, Some(&ov));
            }
            let mut n = 0u32;
            GetOverlappedResult(self.file, &ov, &mut n, true).map_err(|e| format!("write: {e}"))
        }
    }

    pub fn request_stop(&self) {
        if !self.closed.swap(true, Ordering::SeqCst) {
            unsafe {
                let _ = SetEvent(self.stop);
            }
        }
    }
}

impl Drop for HidHandle {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.file);
            let _ = CloseHandle(self.stop);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_usb_and_bluetooth_paths() {
        let usb = r"\?\hid#vid_046d&pid_c541&mi_02&col01#7&25099cba&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        let le = r"\?\HID#{00001812-0000-1000-8000-00805f9b34fb}_Dev_VID&02046d_PID&b023_REV&0010_d1e2f3a4b5c6&Col03#9&1a2b3c4d&0&0002#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        let classic = r"\?\hid#{00001124-0000-1000-8000-00805f9b34fb}_vid&0002046d_pid&b35f&col02#8&2f0e1&0&0001#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        let other = r"\?\hid#{00001812-0000-1000-8000-00805f9b34fb}_dev_vid&021532_pid&0083_rev&0001#x";
        assert!(is_logitech(usb) && is_logitech(le) && is_logitech(classic) && !is_logitech(other));
        assert_eq!(pid_of(usb), Some(0xC541));
        assert_eq!(pid_of(le), Some(0xB023));
        assert_eq!(pid_of(classic), Some(0xB35F));
        assert!(is_bluetooth(0xB023) && !is_bluetooth(0xC548));
    }
}
