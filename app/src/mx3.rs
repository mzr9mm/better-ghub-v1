//! MX Master 3 over a Unifying or Bolt receiver, or over Bluetooth.
use crate::config::{Action, MouseCfg, ThumbMode};
use crate::g915::Battery;
use crate::hidpp::{Channel, PpError};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

pub const PIDS: &[u16] = &[0xC52B, 0xC548];
/// LIGHTSPEED receivers: asked only for a mouse's name.
pub const OTHER_PIDS: &[u16] = &[0xC539, 0xC53A, 0xC53F, 0xC547];

/// Mice the app recognises by name and shows, but cannot set up yet.
pub fn view_only(name: &str) -> Option<&'static str> {
    name.contains("G604").then_some("G604")
}

/// Colour of an MX Master 3 from its extended model id. Only ids seen on real mice are listed;
/// anything else is left to the setting in the app.
pub fn finish(ext: u8) -> Option<&'static str> {
    match ext {
        2 => Some("midgrey"), // seen on a Mid Grey MX Master 3, 2 Dec 2026 (the light finish: Pale Grey on a 3S)
        _ => None,
    }
}

/// MX Master 3's range, used when the mouse does not say.
pub const DPI_FALLBACK: (u16, u16, u16) = (200, 4000, 50);

/// 2201 getSensorDpiList: big-endian values ending in 0. A value `0xE000 | n` between two others
/// means "every n DPI from the one before to the one after".
pub fn decode_dpi_list(b: &[u8]) -> Option<(u16, u16, u16)> {
    let (mut vals, mut step) = (Vec::new(), 0u16);
    for c in b.chunks_exact(2) {
        let v = u16::from_be_bytes([c[0], c[1]]);
        if v == 0 { break; }
        if v >> 13 == 7 { step = v & 0x1FFF; } else { vals.push(v); }
    }
    let (&lo, &hi) = (vals.first()?, vals.last()?);
    // A plain list has no step; its smallest gap is the closest the sensor can do.
    let step = if step > 0 { step } else { vals.windows(2).map(|w| w[1].saturating_sub(w[0])).filter(|&g| g > 0).min().unwrap_or(50) };
    (lo < hi).then_some((lo, hi, step))
}

/// Nearest value the sensor accepts.
pub fn snap_dpi(dpi: u16, (lo, hi, step): (u16, u16, u16)) -> u16 {
    let d = dpi.clamp(lo, hi);
    let step = step.max(1);
    (lo + ((d - lo) + step / 2) / step * step).min(hi)
}

pub const F_INFO: u16 = 0x0003;
pub const F_STATUS: u16 = 0x1D4B;
pub const F_BATTERY: u16 = 0x1000;
pub const F_BATTERY_U: u16 = 0x1004;
pub const F_BUTTONS: u16 = 0x1B04;
pub const F_SMARTSHIFT: u16 = 0x2110;
pub const F_SMARTSHIFT2: u16 = 0x2111;
pub const F_WHEEL: u16 = 0x2121;
pub const F_THUMB: u16 = 0x2150;
pub const F_DPI: u16 = 0x2201;

/// Control ids that can be diverted, with the names used in the config.
pub const BUTTONS: &[(&str, u16)] = &[("middle", 0x52), ("back", 0x53), ("forward", 0x56), ("gesture", 0xC3), ("shift", 0xC4)];
pub fn button_name(cid: u16) -> Option<&'static str> {
    BUTTONS.iter().find(|b| b.1 == cid).map(|b| b.0)
}

pub struct Mx3 {
    pub ch: Arc<Channel>,
    pub dev: u8,
    pub name: String,
    feats: HashMap<u16, u8>,
    /// Wheel units for one diverted thumb wheel step.
    pub thumb_unit: f32,
    /// Sensor DPI (lowest, highest, step), as the mouse reports it.
    pub dpi_range: (u16, u16, u16),
    pub pressed: Mutex<Vec<u16>>,
}

impl Mx3 {
    pub fn connect(ch: Arc<Channel>) -> Result<Self, PpError> {
        let devs: Vec<u8> = if crate::hid::is_bluetooth(ch.pid) { vec![0xFF] } else { (1..=6).collect() };
        let mut answered = false;
        for dev in devs {
            if !ch.ping(dev) { continue; }
            answered = true;
            let mut feats = HashMap::new();
            for id in [F_INFO, F_STATUS, F_BATTERY, F_BATTERY_U, F_BUTTONS, F_SMARTSHIFT, F_SMARTSHIFT2, F_WHEEL, F_THUMB, F_DPI] {
                if let Some(i) = ch.feature(dev, id)? { feats.insert(id, i); }
            }
            if !feats.contains_key(&F_THUMB) || !feats.contains_key(&F_DPI) { continue; }
            let name = ch.name(dev).unwrap_or_else(|| "MX Master 3".into()).replace("Wireless Mouse ", "");
            let mut m = Self { ch: ch.clone(), dev, name, feats, thumb_unit: 18.0, dpi_range: DPI_FALLBACK, pressed: Mutex::new(vec![]) };
            if let Some(r) = m.call(F_DPI, 1, &[0]).ok().and_then(|r| decode_dpi_list(&r[1..])) { m.dpi_range = r; }
            if let Ok(r) = m.call(F_THUMB, 0, &[]) {
                let (native, diverted) = (u16::from_be_bytes([r[0], r[1]]), u16::from_be_bytes([r[2], r[3]]));
                if native > 0 && diverted > 0 { m.thumb_unit = 120.0 * native as f32 / diverted as f32; }
            }
            return Ok(m);
        }
        // Answered but lacks the thumb wheel or DPI: some other device, not one that is asleep.
        Err(if answered { PpError::Io("not an MX Master".into()) } else { PpError::Receiver(0x09) })
    }

    pub fn feature_of(&self, idx: u8) -> Option<u16> {
        self.feats.iter().find(|(_, &i)| i == idx).map(|(&id, _)| id)
    }
    pub fn call(&self, feat: u16, func: u8, p: &[u8]) -> Result<[u8; 16], PpError> {
        let i = *self.feats.get(&feat).ok_or_else(|| PpError::Io(format!("mouse lacks feature {feat:04X}")))?;
        self.ch.request(self.dev, i, func, p)
    }

    pub fn dpi(&self) -> Result<u16, PpError> {
        self.call(F_DPI, 2, &[0]).map(|r| u16::from_be_bytes([r[1], r[2]]))
    }
    pub fn set_dpi(&self, dpi: u16) -> Result<(), PpError> {
        let d = snap_dpi(dpi, self.dpi_range).to_be_bytes();
        self.call(F_DPI, 3, &[0, d[0], d[1]]).map(|_| ())
    }
    /// (ratchet, auto-disengage threshold)
    pub fn wheel_mode(&self) -> Result<(bool, u8), PpError> {
        self.call(F_SMARTSHIFT, 0, &[]).or_else(|_| self.call(F_SMARTSHIFT2, 1, &[])).map(|r| (r[0] == 2, r[1]))
    }
    pub fn set_wheel_mode(&self, ratchet: bool, smart: bool, threshold: u8) -> Result<(), PpError> {
        let t = if smart { threshold.clamp(1, 254) } else { 0xFF };
        let mode = if ratchet { 2 } else { 1 };
        if self.feats.contains_key(&F_SMARTSHIFT) {
            self.call(F_SMARTSHIFT, 1, &[mode, t, 0]).map(|_| ())
        } else {
            self.call(F_SMARTSHIFT2, 2, &[mode, t, 0]).map(|_| ())
        }
    }
    pub fn set_wheel_invert(&self, invert: bool) -> Result<(), PpError> {
        self.call(F_WHEEL, 2, &[(invert as u8) << 2]).map(|_| ())
    }
    pub fn set_thumb(&self, divert: bool, invert: bool) -> Result<(), PpError> {
        self.call(F_THUMB, 2, &[divert as u8, invert as u8]).map(|_| ())
    }
    /// `raw` also reports pointer movement while held, which is what gestures need.
    pub fn set_divert(&self, cid: u16, divert: bool, raw: bool) -> Result<(), PpError> {
        let c = cid.to_be_bytes();
        // Each value bit is paired with a "valid" bit: divert 0x01/0x02, rawXY 0x10/0x20.
        let flags = 0x22 | divert as u8 | if raw { 0x10 } else { 0 };
        self.call(F_BUTTONS, 3, &[c[0], c[1], flags]).map(|_| ())
    }
    pub fn diverted(&self, cid: u16) -> Result<u8, PpError> {
        let c = cid.to_be_bytes();
        self.call(F_BUTTONS, 2, &c).map(|r| r[2])
    }

    pub fn apply(&self, c: &MouseCfg) -> Result<(), PpError> {
        self.set_dpi(c.dpi)?;
        self.set_wheel_mode(c.ratchet, c.smartshift, c.threshold)?;
        self.set_wheel_invert(c.wheel_invert)?;
        let divert = c.thumb != ThumbMode::Native;
        self.set_thumb(divert, !divert && c.thumb_invert)?;
        for (name, cid) in BUTTONS {
            let a = c.buttons.get(*name).unwrap_or(&Action::Default);
            self.set_divert(*cid, *a != Action::Default, matches!(a, Action::Gesture { .. }))?;
        }
        Ok(())
    }

    pub fn release(&self) {
        let _ = self.set_thumb(false, false);
        for (_, cid) in BUTTONS { let _ = self.set_divert(*cid, false, false); }
    }

    /// 0003 getDeviceInfo: (model id of this transport, extended model id). The extended id tells
    /// colour variants of one model apart.
    pub fn model(&self) -> Option<(u16, u8)> {
        let r = self.call(F_INFO, 0, &[]).ok()?;
        Some((u16::from_be_bytes([r[7], r[8]]), r[13]))
    }

    pub fn firmware(&self) -> Option<String> { self.ch.firmware(self.dev, *self.feats.get(&F_INFO)?) }

    pub fn battery(&self) -> Option<Battery> {
        if let Ok(r) = self.call(F_BATTERY, 0, &[]) { return Some(Self::decode_battery(&r)); }
        let r = self.call(F_BATTERY_U, 1, &[]).ok()?;
        Some(Battery { percent: r[0].min(100), charging: matches!(r[2], 1 | 2 | 4), detail: String::new() })
    }
    pub fn decode_battery(r: &[u8; 16]) -> Battery {
        // The level is coarse (100/50/20/5); 0 while charging means "unknown".
        Battery { percent: r[0].min(100), charging: (1..=4).contains(&r[2]), detail: if r[1] > 0 && r[1] < r[0] { format!("{}-{}%", r[1], r[0]) } else { String::new() } }
    }

    /// Newly pressed and newly released control ids.
    pub fn diff_buttons(&self, data: &[u8; 16]) -> (Vec<u16>, Vec<u16>) {
        let now: Vec<u16> = (0..4).map(|i| u16::from_be_bytes([data[i * 2], data[i * 2 + 1]])).filter(|&c| c != 0).collect();
        let mut old = self.pressed.lock().unwrap();
        let down = now.iter().filter(|c| !old.contains(c)).copied().collect();
        let up = old.iter().filter(|c| !now.contains(c)).copied().collect();
        *old = now;
        (down, up)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpi_list_and_snapping() {
        // 200, every 50, 4000
        assert_eq!(decode_dpi_list(&[0x00, 0xC8, 0xE0, 0x32, 0x0F, 0xA0, 0, 0]), Some((200, 4000, 50)));
        assert_eq!(decode_dpi_list(&[0x01, 0x90, 0x03, 0x20, 0x06, 0x40, 0, 0]), Some((400, 1600, 400)));
        assert_eq!(decode_dpi_list(&[0, 0]), None);
        let r = (200, 4000, 50);
        assert_eq!(snap_dpi(1234, r), 1250);
        assert_eq!(snap_dpi(1220, r), 1200);
        assert_eq!(snap_dpi(50, r), 200);
        assert_eq!(snap_dpi(9000, r), 4000);
    }
}
