//! Logitech G915 over HID++ 2.0.
use crate::hidpp::{Channel, PpError};
use crate::layout;
use crate::lighting::{self, Frame, Rgb};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const PID_LIGHTSPEED: u16 = 0xC541;
pub const PID_WIRED: u16 = 0xC33E;

pub const F_INFO: u16 = 0x0003;
pub const F_STATUS: u16 = 0x1D4B;
pub const F_VOLTAGE: u16 = 0x1001;
pub const F_DISABLE: u16 = 0x4522;
pub const F_GKEY: u16 = 0x8010;
pub const F_MKEY: u16 = 0x8020;
pub const F_MR: u16 = 0x8030;
pub const F_BRIGHT: u16 = 0x8040;
pub const F_RGB: u16 = 0x8071;
pub const F_PERKEY: u16 = 0x8081;
pub const F_ONBOARD: u16 = 0x8100;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Battery { pub percent: u8, pub charging: bool, pub detail: String }

#[derive(Debug, PartialEq, Clone, Copy)]
enum Showing { Unknown, Direct, Effect(u8) }

pub struct G915 {
    pub ch: Arc<Channel>,
    pub dev: u8,
    pub wired: bool,
    pub bt: bool,
    feats: HashMap<u16, u8>,
    led: Mutex<(Showing, Vec<Option<Rgb>>)>,
    /// Lighting commands the firmware refused and we repeated.
    pub refused: AtomicU64,
}

impl G915 {
    pub fn connect(ch: Arc<Channel>) -> Result<Self, PpError> {
        let wired = ch.pid == PID_WIRED;
        let bt = crate::hid::is_bluetooth(ch.pid);
        // Cable and Bluetooth talk to the keyboard itself (0xFF); Lightspeed to receiver slot 1.
        let dev = if wired || bt { 0xFF } else { 1 };
        if !ch.ping(dev) {
            return Err(PpError::Receiver(0x09));
        }
        let mut feats = HashMap::new();
        for id in [F_INFO, F_STATUS, F_VOLTAGE, F_DISABLE, F_GKEY, F_MKEY, F_MR, F_BRIGHT, F_RGB, F_PERKEY, F_ONBOARD] {
            if let Some(i) = ch.feature(dev, id)? {
                feats.insert(id, i);
            }
        }
        // Over Bluetooth any Logitech device may answer; only a G915 has per-key lighting.
        if bt && !feats.contains_key(&F_PERKEY) {
            return Err(PpError::Io("not a G915".into()));
        }
        Ok(Self { ch, dev, wired, bt, feats, led: Mutex::new((Showing::Unknown, vec![None; layout::KEYS.len()])), refused: AtomicU64::new(0) })
    }

    pub fn feature_of(&self, idx: u8) -> Option<u16> {
        self.feats.iter().find(|(_, &i)| i == idx).map(|(&id, _)| id)
    }
    pub fn has(&self, id: u16) -> bool { self.feats.contains_key(&id) }
    pub fn link_name(&self) -> &'static str {
        if self.wired { "USB cable" } else if self.bt { "Bluetooth" } else { "Lightspeed" }
    }

    pub fn features(&self) -> Vec<(u16, u8)> {
        let mut v: Vec<_> = self.feats.iter().map(|(a, b)| (*a, *b)).collect();
        v.sort();
        v
    }

    pub fn call(&self, feat: u16, func: u8, p: &[u8]) -> Result<[u8; 16], PpError> {
        let i = *self.feats.get(&feat).ok_or_else(|| PpError::Io(format!("keyboard lacks feature {feat:04X}")))?;
        self.ch.request(self.dev, i, func, p)
    }

    /// Host mode, LED and power control ours, G-keys diverted. Safe to call again after a reconnect.
    pub fn take_control(&self) -> Result<(), PpError> {
        self.call(F_ONBOARD, 1, &[2])?;
        // manageSwControl: set, own effects and power mode. Activity notifications (bit 1 of the last
        // byte) stay off: they repeat endlessly and Windows already reports idle time.
        self.call(F_RGB, 5, &[1, 3, 5])?;
        self.full_power()?;
        self.call(F_GKEY, 2, &[1])?;
        self.invalidate();
        Ok(())
    }

    /// Hands the keyboard back to its own memory.
    pub fn release(&self) {
        let _ = self.call(F_DISABLE, 3, &[]);
        let _ = self.call(F_MR, 0, &[0]);
        let _ = self.call(F_GKEY, 2, &[0]);
        let _ = self.call(F_RGB, 5, &[1, 0, 0]);
        let _ = self.call(F_ONBOARD, 1, &[1]);
        self.invalidate();
    }

    /// Puts lighting back under our control without touching keys or profiles.
    pub fn retake_lights(&self) -> Result<(), PpError> {
        self.call(F_RGB, 5, &[1, 3, 5])?;
        self.full_power()?;
        self.invalidate();
        Ok(())
    }

    /// Whether the firmware still lets us drive the LEDs.
    pub fn owns_lights(&self) -> Result<bool, PpError> {
        self.call(F_RGB, 5, &[0]).map(|r| r[1] & 1 == 1)
    }

    /// The firmware refused lighting because it no longer considers us in control.
    pub fn lost_control(e: &PpError) -> bool { matches!(e, PpError::Device(5)) }

    /// Sends every colour again on the next frame, without the effect reset that blanks the keys.
    pub fn repaint(&self) { self.led.lock().unwrap().1.fill(None); }

    pub fn invalidate(&self) {
        let mut l = self.led.lock().unwrap();
        l.0 = Showing::Unknown;
        l.1.fill(None);
    }

    pub fn set_bank_led(&self, bank: u8) -> Result<(), PpError> {
        self.call(F_MKEY, 1, &[1 << bank.min(2)]).map(|_| ())
    }
    pub fn set_mr_led(&self, on: bool) -> Result<(), PpError> {
        self.call(F_MR, 0, &[on as u8]).map(|_| ())
    }
    pub fn set_brightness(&self, pct: u8) -> Result<(), PpError> {
        self.call(F_BRIGHT, 2, &[0, pct.min(100)]).map(|_| ())
    }
    pub fn brightness(&self) -> Result<u8, PpError> {
        self.call(F_BRIGHT, 1, &[]).map(|r| r[1])
    }

    /// Full power, so frames we stream are shown. Mode 1 = full.
    pub fn full_power(&self) -> Result<(), PpError> {
        self.call(F_RGB, 8, &[1, 1]).map(|_| ())
    }

    pub fn power(&self) -> Result<u8, PpError> {
        self.call(F_RGB, 8, &[0]).map(|r| r[1])
    }

    pub fn set_disabled(&self, keys: &[String]) -> Result<(), PpError> {
        let usages: Vec<u8> = keys.iter().filter_map(|k| usage(k)).take(16).collect();
        self.call(F_DISABLE, 3, &[])?;
        if !usages.is_empty() {
            self.call(F_DISABLE, 1, &usages)?;
        }
        Ok(())
    }

    pub fn firmware(&self) -> Option<String> { self.ch.firmware(self.dev, *self.feats.get(&F_INFO)?) }

    pub fn battery(&self) -> Option<Battery> {
        let r = self.call(F_VOLTAGE, 0, &[]).ok()?;
        Some(Self::decode_battery(&r))
    }
    pub fn decode_battery(r: &[u8; 16]) -> Battery {
        let mv = u16::from_be_bytes([r[0], r[1]]);
        let charging = r[2] & 0x80 != 0;
        Battery { percent: volts_to_percent(mv), charging, detail: format!("{:.2} V", mv as f32 / 1000.0) }
    }

    fn set_effect(&self, cluster: u8, effect: u8) -> Result<(), PpError> {
        let mut p = [0u8; 13];
        p[0] = cluster;
        p[1] = effect;
        p[12] = 1; // volatile: never written to flash
        let mut r = self.call(F_RGB, 1, &p);
        for _ in 0..5 {
            if !matches!(r, Err(PpError::Device(8)) | Err(PpError::Timeout)) { break; }
            self.refused.fetch_add(1, Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(25));
            r = self.call(F_RGB, 1, &p);
        }
        // 5 is kept as it is: it means software control was lost, and the engine takes it back.
        r.map(|_| ()).map_err(|e| if Self::lost_control(&e) { e } else { PpError::Io(format!("effect {effect} on zone {cluster}: {e}")) })
    }

    /// Plays the keyboard's own stored lighting (effect 6 of the key cluster is the custom map).
    pub fn show_onboard(&self) -> Result<(), PpError> {
        let mut l = self.led.lock().unwrap();
        if l.0 != Showing::Effect(6) {
            self.set_effect(0, 2)?;
            self.set_effect(1, 6)?;
            l.0 = Showing::Effect(6);
            l.1.fill(None);
        }
        Ok(())
    }

    pub fn show(&self, f: &Frame) -> Result<usize, PpError> {
        let mut l = self.led.lock().unwrap();
        if l.0 != Showing::Direct {
            self.set_effect(0, 0)?;
            self.set_effect(1, 0)?;
            l.0 = Showing::Direct;
            l.1.fill(None);
        }
        let pk = lighting::packets(&l.1, f);
        if pk.is_empty() {
            return Ok(0);
        }
        let i = *self.feats.get(&F_PERKEY).ok_or(PpError::Io("no per-key lighting".into()))?;
        let send = |func: u8, p: &[u8]| {
            // Setting colours twice is harmless, so a lost or refused packet is simply repeated.
            let mut r = self.ch.request_t(self.dev, i, func, p, 60);
            for _ in 0..3 {
                match &r {
                    Err(PpError::Timeout) => {}
                    // 5 internal, 8 busy: both pass once the firmware has finished what it was doing.
                    Err(PpError::Device(5 | 8)) => { self.refused.fetch_add(1, Ordering::Relaxed); std::thread::sleep(Duration::from_millis(15)); }
                    _ => break,
                }
                r = self.ch.request_t(self.dev, i, func, p, 120);
            }
            r.map_err(|e| PpError::Io(format!("per-key call {func}: {e}")))
        };
        for (func, p) in &pk {
            if let Err(e) = send(*func, p) {
                l.0 = Showing::Unknown;
                l.1.fill(None);
                return Err(e);
            }
        }
        if let Err(e) = send(7, &[]) {
            l.0 = Showing::Unknown;
            l.1.fill(None);
            return Err(e);
        }
        for (c, n) in l.1.iter_mut().zip(f) { *c = Some(*n); }
        Ok(pk.len())
    }
}

/// HID usage for keys the firmware can disable.
fn usage(id: &str) -> Option<u8> {
    let k = layout::by_id(id)?;
    Some(match k.led {
        0x01..=0x62 => k.led + 3,
        0x68..=0x6F => k.led + 0x78,
        _ => return None,
    })
}

fn volts_to_percent(mv: u16) -> u8 {
    const T: &[(u16, u8)] = &[(4186, 100), (4067, 90), (3989, 80), (3922, 70), (3859, 60), (3811, 50), (3778, 40), (3751, 30), (3717, 20), (3671, 10), (3646, 5), (3500, 0)];
    if mv >= T[0].0 { return 100; }
    for w in T.windows(2) {
        let ((h, ph), (l, pl)) = (w[0], w[1]);
        if mv >= l {
            return pl + ((mv - l) as u32 * (ph - pl) as u32 / (h - l) as u32) as u8;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn usages() {
        assert_eq!(usage("a"), Some(0x04));
        assert_eq!(usage("lwin"), Some(0xE3));
        assert_eq!(usage("menu"), Some(0x65));
        assert_eq!(usage("g1"), None);
    }
    #[test]
    fn battery_curve() {
        assert_eq!(volts_to_percent(4300), 100);
        assert_eq!(volts_to_percent(3000), 0);
        assert!((85..=92).contains(&volts_to_percent(4064)));
    }
}
