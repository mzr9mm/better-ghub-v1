//! HID++ 2.0 request/response channel over one receiver, one wired device or one Bluetooth device.
//!
//! Each channel owns reader threads for the short (0x10) and long (0x11) collections. A reply is
//! accepted only when device, feature, function and a per-request software id all match, so a late
//! reply can never be mistaken for the answer to a newer request, and unsolicited events (G-keys,
//! buttons, wheel) are always delivered instead of being swallowed while waiting for a reply.
//!
//! One request is outstanding at a time. The G915 silently drops commands that arrive while it is
//! still answering, so lighting is sent the same way rather than pipelined.
use crate::hid::{self, HidHandle, HidInfo};
use crossbeam_channel::{bounded, Sender};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub type Payload = [u8; 16];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PpError {
    Timeout,
    /// HID++ 2.0 error code
    Device(u8),
    /// Receiver-level (HID++ 1.0) error: usually "device asleep or not connected"
    Receiver(u8),
    Io(String),
}
impl std::fmt::Display for PpError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PpError::Timeout => write!(f, "no reply"),
            PpError::Device(c) => write!(f, "device error 0x{c:02X}"),
            PpError::Receiver(c) => write!(f, "device offline (0x{c:02X})"),
            PpError::Io(e) => write!(f, "{e}"),
        }
    }
}

#[derive(Debug, Clone)]
pub enum PpEvent {
    /// Unsolicited notification from a device feature.
    Report { dev: u8, feat: u8, func: u8, data: Payload },
    /// Receiver says a paired device came up or went down.
    Link { dev: u8, up: bool },
    /// Answer to a command some other program sent.
    Foreign { dev: u8, feat: u8, func: u8 },
    /// Interface unplugged.
    Gone,
}

/// Set BGHUB_TRACE=1 to print raw traffic.
static TRACE: std::sync::LazyLock<bool> = std::sync::LazyLock::new(|| std::env::var_os("BGHUB_TRACE").is_some());

/// We label our commands 0x8 to 0xE; 0 marks events. Anything else was sent by another program.
fn foreign(fnsw: u8) -> bool { matches!(fnsw & 0x0F, 1..=7 | 0x0F) }

struct Pending {
    dev: u8,
    feat: u8,
    fnsw: u8,
    tx: Sender<Result<Payload, PpError>>,
}

struct Core {
    pending: Mutex<Option<Pending>>,
    alive: AtomicBool,
    sink: Box<dyn Fn(PpEvent) + Send + Sync>,
}

impl Core {
    fn complete(&self, dev: u8, feat: u8, fnsw: u8, res: Result<Payload, PpError>) -> bool {
        let mut g = self.pending.lock().unwrap();
        match g.as_ref() {
            Some(p) if p.dev == dev && p.feat == feat && p.fnsw == fnsw => {
                let _ = g.take().unwrap().tx.send(res);
                true
            }
            _ => false,
        }
    }

    fn dispatch(&self, r: &[u8]) {
        if *TRACE { eprintln!("< {r:02X?}"); }
        if r.len() >= 20 && r[0] == 0x11 {
            let mut data = [0u8; 16];
            data.copy_from_slice(&r[4..20]);
            let (dev, feat, fnsw) = (r[1], r[2], r[3]);
            if feat == 0xFF {
                self.complete(dev, fnsw, data[0], Err(PpError::Device(data[1])));
            } else if fnsw & 0x0F == 0 {
                (self.sink)(PpEvent::Report { dev, feat, func: fnsw >> 4, data });
            } else if foreign(fnsw) {
                (self.sink)(PpEvent::Foreign { dev, feat, func: fnsw >> 4 });
            } else {
                self.complete(dev, feat, fnsw, Ok(data));
            }
        } else if r.len() >= 7 && r[0] == 0x10 {
            match r[2] {
                0x8F => {
                    self.complete(r[1], r[3], r[4], Err(PpError::Receiver(r[5])));
                }
                0x41 => (self.sink)(PpEvent::Link { dev: r[1], up: r[4] & 0x40 == 0 }),
                0x40 => (self.sink)(PpEvent::Link { dev: r[1], up: false }),
                _ => {}
            }
        }
    }
}

pub struct Channel {
    pub pid: u16,
    long: Arc<HidHandle>,
    short: Option<Arc<HidHandle>>,
    core: Arc<Core>,
    turn: Mutex<()>,
    sw: AtomicU8,
}

impl Channel {
    /// Opens the HID++ collections of the interface with product id `pid`.
    pub fn open(pid: u16, sink: impl Fn(PpEvent) + Send + Sync + 'static) -> Result<Arc<Self>, String> {
        let infos: Vec<HidInfo> = hid::list_paths()
            .iter()
            .filter(|p| hid::pid_of(p) == Some(pid))
            .filter_map(|p| hid::describe(p))
            .filter(|i| i.usage_page == 0xFF00 || i.usage_page == 0xFF43)
            .collect();
        let long = infos.iter().find(|i| i.out_len == 20 && i.in_len == 20).ok_or("no HID++ interface")?;
        let short = infos.iter().find(|i| i.out_len == 7 && i.in_len == 7);
        let long = Arc::new(HidHandle::open(long)?);
        let short = short.and_then(|s| HidHandle::open(s).ok()).map(Arc::new);
        let core = Arc::new(Core {
            pending: Mutex::new(None),
            alive: AtomicBool::new(true),
            sink: Box::new(sink),
        });
        for h in std::iter::once(&long).chain(short.as_ref()) {
            let (h, core) = (h.clone(), core.clone());
            std::thread::spawn(move || loop {
                match h.read() {
                    Ok(Some(r)) => core.dispatch(&r),
                    Ok(None) => return,
                    Err(_) => {
                        if core.alive.swap(false, Ordering::SeqCst) {
                            (core.sink)(PpEvent::Gone);
                        }
                        return;
                    }
                }
            });
        }
        let ch = Arc::new(Self { pid, long, short, core, turn: Mutex::new(()), sw: AtomicU8::new(0) });
        ch.enable_link_notifications();
        Ok(ch)
    }

    pub fn alive(&self) -> bool {
        self.core.alive.load(Ordering::SeqCst)
    }

    /// HID++ 1.0 register 0x00: ask the receiver to announce devices going up and down.
    fn enable_link_notifications(&self) {
        if matches!(self.pid, 0xC52B | 0xC541 | 0xC548) {
            if let Some(s) = &self.short {
                let _ = s.write(&[0x10, 0xFF, 0x80, 0x00, 0x00, 0x09, 0x00]);
            }
        }
    }

    pub fn request(&self, dev: u8, feat: u8, func: u8, params: &[u8]) -> Result<Payload, PpError> {
        self.request_t(dev, feat, func, params, 400)
    }

    pub fn request_t(&self, dev: u8, feat: u8, func: u8, params: &[u8], ms: u64) -> Result<Payload, PpError> {
        let _turn = self.turn.lock().unwrap();
        if !self.alive() {
            return Err(PpError::Io("disconnected".into()));
        }
        // Rotate 0x8..=0xE so consecutive identical requests stay distinguishable.
        let sw = 0x08 + self.sw.fetch_add(1, Ordering::Relaxed) % 7;
        let fnsw = (func << 4) | sw;
        let mut pkt = [0u8; 20];
        pkt[0] = 0x11;
        pkt[1] = dev;
        pkt[2] = feat;
        pkt[3] = fnsw;
        let n = params.len().min(16);
        pkt[4..4 + n].copy_from_slice(&params[..n]);
        if *TRACE { eprintln!("> {pkt:02X?}"); }
        let (tx, rx) = bounded(1);
        *self.core.pending.lock().unwrap() = Some(Pending { dev, feat, fnsw, tx });
        let out = match self.long.write(&pkt) {
            Err(e) => Err(PpError::Io(e)),
            Ok(()) => rx.recv_timeout(Duration::from_millis(ms)).unwrap_or(Err(PpError::Timeout)),
        };
        *self.core.pending.lock().unwrap() = None;
        out
    }

    /// Feature index for a feature id, `None` when the device does not implement it.
    pub fn feature(&self, dev: u8, id: u16) -> Result<Option<u8>, PpError> {
        let mut last = PpError::Timeout;
        for _ in 0..3 {
            match self.request(dev, 0, 0, &id.to_be_bytes()) {
                Ok(r) => return Ok((r[0] != 0).then_some(r[0])),
                Err(PpError::Timeout) => last = PpError::Timeout,
                Err(e) => return Err(e),
            }
        }
        Err(last)
    }

    /// Short-timeout liveness check.
    pub fn ping(&self, dev: u8) -> bool {
        matches!(self.request_t(dev, 0, 1, &[0, 0, 0x5A], 250), Ok(r) if r[2] == 0x5A)
    }

    /// Version of the main firmware from 0003 (getFwInfo), written like G HUB does: "9.4.42".
    pub fn firmware(&self, dev: u8, idx: u8) -> Option<String> {
        let n = self.request(dev, idx, 0, &[]).ok()?[0];
        for e in 0..n.min(8) {
            let r = self.request(dev, idx, 1, &[e]).ok()?;
            if r[0] & 0x0F == 0 { return Some(format!("{:x}.{:x}.{:x}", r[4], r[5], u16::from_be_bytes([r[6], r[7]]))); }
        }
        None
    }

    pub fn name(&self, dev: u8) -> Option<String> {
        let f = self.feature(dev, 0x0005).ok()??;
        let len = (self.request(dev, f, 0, &[]).ok()?[0] as usize).min(64);
        let mut s = Vec::new();
        while s.len() < len {
            s.extend_from_slice(&self.request(dev, f, 1, &[s.len() as u8]).ok()?);
        }
        s.truncate(len);
        Some(String::from_utf8_lossy(&s).trim_matches(['\0', ' ']).to_string())
    }
}

impl Drop for Channel {
    fn drop(&mut self) {
        self.core.alive.store(false, Ordering::SeqCst);
        self.long.request_stop();
        if let Some(s) = &self.short {
            s.request_stop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_other_programs_are_foreign() {
        let (tx, rx) = crossbeam_channel::unbounded();
        let core = Core { pending: Mutex::new(None), alive: AtomicBool::new(true), sink: Box::new(move |e| { let _ = tx.send(e); }) };
        let report = |fnsw: u8| { let mut r = [0u8; 20]; r[..4].copy_from_slice(&[0x11, 1, 0x0A, fnsw]); r };
        for sw in 0x8..=0xEu8 { core.dispatch(&report(0x80 | sw)); }
        assert!(rx.try_recv().is_err(), "our own late replies are not foreign");
        core.dispatch(&report(0x8F));
        assert!(matches!(rx.try_recv(), Ok(PpEvent::Foreign { dev: 1, feat: 0x0A, func: 8 })));
        core.dispatch(&report(0x10));
        assert!(matches!(rx.try_recv(), Ok(PpEvent::Report { func: 1, .. })));
    }
}
