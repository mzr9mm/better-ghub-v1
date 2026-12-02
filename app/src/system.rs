//! Windows helpers: foreground app, idle time, processes, autostart.
use std::collections::BTreeSet;
use windows::core::{w, PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::Registry::*;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::*;

fn exe_of(hwnd: HWND) -> Option<String> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 { return None; }
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(p);
        ok.then(|| String::from_utf16_lossy(&buf[..n as usize]).rsplit('\\').next().unwrap_or("").to_lowercase())
    }
}
pub fn foreground_exe() -> Option<String> {
    let h = unsafe { GetForegroundWindow() };
    if h.0.is_null() { None } else { exe_of(h) }
}
/// Milliseconds from an input to now. The input's time can be a few ms ahead of the coarser system
/// clock; taken as unsigned that reads as 49 days of idling, which switched the lights off mid-typing.
fn since(now: u32, input: u32) -> u32 { (now.wrapping_sub(input) as i32).max(0) as u32 }
/// How often the input time was ahead of the clock, and by how much at most, over `secs`.
pub fn idle_race(secs: f32) -> (u32, u32, u32, u32) {
    let t = std::time::Instant::now();
    let (mut n, mut ahead, mut most, mut inputs, mut last) = (0, 0, 0, 0, 0);
    while t.elapsed().as_secs_f32() < secs {
        let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        let d = unsafe { let _ = GetLastInputInfo(&mut i); GetTickCount().wrapping_sub(i.dwTime) as i32 };
        n += 1;
        if i.dwTime != last { inputs += 1; last = i.dwTime; }
        if d < 0 { ahead += 1; most = most.max(-d as u32); }
        std::thread::sleep(std::time::Duration::from_millis(2));
    }
    (n, inputs, ahead, most)
}
pub fn idle_secs() -> f32 {
    let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe { if GetLastInputInfo(&mut i).as_bool() { since(GetTickCount(), i.dwTime) as f32 / 1000.0 } else { 0.0 } }
}
/// The real Documents folder, wherever it was moved to.
pub fn documents() -> std::path::PathBuf {
    use windows::Win32::UI::Shell::{FOLDERID_Documents, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe { SHGetKnownFolderPath(&FOLDERID_Documents, KF_FLAG_DEFAULT, None) }.ok().and_then(|p| unsafe { p.to_string() }.ok()).unwrap_or_default().into()
}
pub fn window_exes() -> Vec<String> {
    unsafe extern "system" fn cb(h: HWND, l: LPARAM) -> BOOL {
        if IsWindowVisible(h).as_bool() && GetWindowTextLengthW(h) > 0 {
            if let Some(e) = exe_of(h) { (*(l.0 as *mut BTreeSet<String>)).insert(e); }
        }
        TRUE
    }
    let mut s = BTreeSet::new();
    unsafe { let _ = EnumWindows(Some(cb), LPARAM(&mut s as *mut _ as isize)); }
    s.into_iter().collect()
}

pub const GHUB: &[&str] = &["lghub_system_tray.exe", "lghub_agent.exe", "lghub.exe", "lghub_updater.exe"];
pub const OPTIONS: &[&str] = &["logioptionsplus_agent.exe", "logioptionsplus.exe", "logioptionsplus_appbroker.exe", "logipluginservice.exe", "logipluginserviceext.exe", "logioptionsplus_updater.exe"];

fn processes() -> Vec<(u32, String)> {
    let mut v = vec![];
    unsafe {
        let Ok(s) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return v };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(s, &mut e).is_ok();
        while ok {
            let n = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
            v.push((e.th32ProcessID, String::from_utf16_lossy(&e.szExeFile[..n]).to_lowercase()));
            ok = Process32NextW(s, &mut e).is_ok();
        }
        let _ = CloseHandle(s);
    }
    v
}
/// (G HUB running, Options+ running). Only the agents talk to devices.
pub fn conflicts() -> (bool, bool) {
    let p = processes();
    let has = |n: &str| p.iter().any(|x| x.1 == n);
    (has("lghub_agent.exe"), has("logioptionsplus_agent.exe"))
}
/// Ends the named processes; returns those that could not be ended.
pub fn stop(names: &[&str]) -> Vec<String> {
    let mut failed = vec![];
    for (pid, n) in processes() {
        if !names.contains(&n.as_str()) { continue; }
        let ok = unsafe {
            match OpenProcess(PROCESS_TERMINATE, false, pid) {
                Ok(h) => { let r = TerminateProcess(h, 0).is_ok(); let _ = CloseHandle(h); r }
                Err(_) => false,
            }
        };
        if !ok { failed.push(n); }
    }
    failed
}

const RUN: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const NAME: PCWSTR = w!("Better G-Hub");
pub fn autostart() -> bool {
    unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN, NAME, RRF_RT_REG_SZ, None, None, None).is_ok() }
}
pub fn set_autostart(on: bool) -> Result<(), String> {
    unsafe {
        if !on {
            let r = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, NAME);
            return if r.is_ok() || r == ERROR_FILE_NOT_FOUND { Ok(()) } else { Err(format!("{r:?}")) };
        }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let v: Vec<u16> = format!("\"{}\" --hidden", exe.display()).encode_utf16().chain(std::iter::once(0)).collect();
        RegSetKeyValueW(HKEY_CURRENT_USER, RUN, NAME, REG_SZ.0, Some(v.as_ptr() as *const _), (v.len() * 2) as u32).ok().map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn input_ahead_of_the_clock_is_not_idling() {
        assert_eq!(super::since(1000, 1009), 0);
        assert_eq!(super::since(5000, 2000), 3000);
        assert_eq!(super::since(500, u32::MAX - 499), 1000);
    }
}

/// Mutes or unmutes the default microphone (both the console and the communications default, so
/// Discord, Teams and games all hear the change). Returns whether it is muted now.
pub fn toggle_mic() -> Result<bool, String> {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eCapture, eCommunications, eConsole, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    let fail = |e: windows::core::Error| format!("Microphone: {}", e.message());
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(fail)?;
        let main = en.GetDefaultAudioEndpoint(eCapture, eConsole).map_err(|_| "No microphone found".to_string())?;
        let v: IAudioEndpointVolume = main.Activate(CLSCTX_ALL, None).map_err(fail)?;
        let mute = !v.GetMute().map_err(fail)?.as_bool();
        v.SetMute(mute, std::ptr::null()).map_err(fail)?;
        if let Ok(comm) = en.GetDefaultAudioEndpoint(eCapture, eCommunications) {
            if let Ok(c) = comm.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) { let _ = c.SetMute(mute, std::ptr::null()); }
        }
        Ok(mute)
    }
}
