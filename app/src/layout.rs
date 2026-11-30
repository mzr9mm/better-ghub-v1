//! Physical layout of the owner's G915: tall EU Enter, `\` beside it, full 2.25u left Shift.
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Group { G, Fn, Alpha, Num, Mod, Nav, Arrow, Pad, Media, Logo }

/// `led` is the 0x8081 zone id, `scan` the set-1 scan code (0xE0xx for extended keys, 0 for none).
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Key { pub id: &'static str, pub label: &'static str, pub led: u8, pub scan: u16, pub x: f32, pub y: f32, pub w: f32, pub h: f32, pub group: Group }

const fn k(id: &'static str, label: &'static str, led: u8, scan: u16, x: f32, y: f32, w: f32, h: f32, group: Group) -> Key {
    Key { id, label, led, scan, x, y, w, h, group }
}
use Group::*;

pub const KEYS: &[Key] = &[
    k("logo", "G", 0xD2, 0, 0.05, -0.2, 0.9, 0.9, Logo),
    k("bright", "☀", 0x99, 0, 10.95, -0.15, 0.7, 0.7, Media),
    k("prev", "⏮", 0x9E, 0xE010, 19.9, 1.1, 0.8, 0.8, Media),
    k("play", "⏯", 0x9B, 0xE022, 20.9, 1.1, 0.8, 0.8, Media),
    k("next", "⏭", 0x9D, 0xE019, 21.9, 1.1, 0.8, 0.8, Media),
    k("mute", "🔇", 0x9C, 0xE020, 22.9, 1.1, 0.8, 0.8, Media),
    k("esc", "Esc", 0x26, 0x01, 1.4, 1.0, 1.0, 1.0, Fn),
    k("f1", "F1", 0x37, 0x3B, 3.1, 1.0, 1.0, 1.0, Fn),
    k("f2", "F2", 0x38, 0x3C, 4.1, 1.0, 1.0, 1.0, Fn),
    k("f3", "F3", 0x39, 0x3D, 5.1, 1.0, 1.0, 1.0, Fn),
    k("f4", "F4", 0x3A, 0x3E, 6.1, 1.0, 1.0, 1.0, Fn),
    k("f5", "F5", 0x3B, 0x3F, 7.75, 1.0, 1.0, 1.0, Fn),
    k("f6", "F6", 0x3C, 0x40, 8.75, 1.0, 1.0, 1.0, Fn),
    k("f7", "F7", 0x3D, 0x41, 9.75, 1.0, 1.0, 1.0, Fn),
    k("f8", "F8", 0x3E, 0x42, 10.75, 1.0, 1.0, 1.0, Fn),
    k("f9", "F9", 0x3F, 0x43, 12.4, 1.0, 1.0, 1.0, Fn),
    k("f10", "F10", 0x40, 0x44, 13.4, 1.0, 1.0, 1.0, Fn),
    k("f11", "F11", 0x41, 0x57, 14.4, 1.0, 1.0, 1.0, Fn),
    k("f12", "F12", 0x42, 0x58, 15.4, 1.0, 1.0, 1.0, Fn),
    k("prtsc", "PrtSc", 0x43, 0xE037, 16.65, 1.0, 1.0, 1.0, Nav),
    k("scrlk", "ScrLk", 0x44, 0x46, 17.65, 1.0, 1.0, 1.0, Nav),
    k("pause", "Pause", 0x45, 0, 18.65, 1.0, 1.0, 1.0, Nav),
    k("g1", "G1", 0xB4, 0, 0.0, 2.2, 1.0, 1.0, G),
    k("grave", "`", 0x32, 0x29, 1.4, 2.2, 1.0, 1.0, Num),
    k("1", "1", 0x1B, 0x02, 2.4, 2.2, 1.0, 1.0, Num),
    k("2", "2", 0x1C, 0x03, 3.4, 2.2, 1.0, 1.0, Num),
    k("3", "3", 0x1D, 0x04, 4.4, 2.2, 1.0, 1.0, Num),
    k("4", "4", 0x1E, 0x05, 5.4, 2.2, 1.0, 1.0, Num),
    k("5", "5 €", 0x1F, 0x06, 6.4, 2.2, 1.0, 1.0, Num),
    k("6", "6", 0x20, 0x07, 7.4, 2.2, 1.0, 1.0, Num),
    k("7", "7", 0x21, 0x08, 8.4, 2.2, 1.0, 1.0, Num),
    k("8", "8", 0x22, 0x09, 9.4, 2.2, 1.0, 1.0, Num),
    k("9", "9", 0x23, 0x0A, 10.4, 2.2, 1.0, 1.0, Num),
    k("0", "0", 0x24, 0x0B, 11.4, 2.2, 1.0, 1.0, Num),
    k("minus", "-", 0x2A, 0x0C, 12.4, 2.2, 1.0, 1.0, Num),
    k("equal", "=", 0x2B, 0x0D, 13.4, 2.2, 1.0, 1.0, Num),
    k("bksp", "←", 0x27, 0x0E, 14.4, 2.2, 2.0, 1.0, Mod),
    k("ins", "Ins", 0x46, 0xE052, 16.65, 2.2, 1.0, 1.0, Nav),
    k("home", "Home", 0x47, 0xE047, 17.65, 2.2, 1.0, 1.0, Nav),
    k("pgup", "PgUp", 0x48, 0xE049, 18.65, 2.2, 1.0, 1.0, Nav),
    k("numlk", "Num", 0x50, 0x45, 19.85, 2.2, 1.0, 1.0, Pad),
    k("kpdiv", "/", 0x51, 0xE035, 20.85, 2.2, 1.0, 1.0, Pad),
    k("kpmul", "*", 0x52, 0x37, 21.85, 2.2, 1.0, 1.0, Pad),
    k("kpsub", "-", 0x53, 0x4A, 22.85, 2.2, 1.0, 1.0, Pad),
    k("g2", "G2", 0xB5, 0, 0.0, 3.2, 1.0, 1.0, G),
    k("tab", "Tab", 0x28, 0x0F, 1.4, 3.2, 1.5, 1.0, Mod),
    k("q", "Q", 0x11, 0x10, 2.9, 3.2, 1.0, 1.0, Alpha),
    k("w", "W", 0x17, 0x11, 3.9, 3.2, 1.0, 1.0, Alpha),
    k("e", "E", 0x05, 0x12, 4.9, 3.2, 1.0, 1.0, Alpha),
    k("r", "R", 0x12, 0x13, 5.9, 3.2, 1.0, 1.0, Alpha),
    k("t", "T", 0x14, 0x14, 6.9, 3.2, 1.0, 1.0, Alpha),
    k("y", "Y", 0x19, 0x15, 7.9, 3.2, 1.0, 1.0, Alpha),
    k("u", "U", 0x15, 0x16, 8.9, 3.2, 1.0, 1.0, Alpha),
    k("i", "I", 0x09, 0x17, 9.9, 3.2, 1.0, 1.0, Alpha),
    k("o", "O", 0x0F, 0x18, 10.9, 3.2, 1.0, 1.0, Alpha),
    k("p", "P", 0x10, 0x19, 11.9, 3.2, 1.0, 1.0, Alpha),
    k("lbrack", "[", 0x2C, 0x1A, 12.9, 3.2, 1.0, 1.0, Alpha),
    k("rbrack", "]", 0x2D, 0x1B, 13.9, 3.2, 1.0, 1.0, Alpha),
    k("enter", "Enter", 0x25, 0x1C, 14.9, 3.2, 1.5, 2.0, Mod),
    k("del", "Del", 0x49, 0xE053, 16.65, 3.2, 1.0, 1.0, Nav),
    k("end", "End", 0x4A, 0xE04F, 17.65, 3.2, 1.0, 1.0, Nav),
    k("pgdn", "PgDn", 0x4B, 0xE051, 18.65, 3.2, 1.0, 1.0, Nav),
    k("kp7", "7", 0x5C, 0x47, 19.85, 3.2, 1.0, 1.0, Pad),
    k("kp8", "8", 0x5D, 0x48, 20.85, 3.2, 1.0, 1.0, Pad),
    k("kp9", "9", 0x5E, 0x49, 21.85, 3.2, 1.0, 1.0, Pad),
    k("kpadd", "+", 0x54, 0x4E, 22.85, 3.2, 1.0, 2.0, Pad),
    k("g3", "G3", 0xB6, 0, 0.0, 4.2, 1.0, 1.0, G),
    k("caps", "Caps", 0x36, 0x3A, 1.4, 4.2, 1.75, 1.0, Mod),
    k("a", "A", 0x01, 0x1E, 3.15, 4.2, 1.0, 1.0, Alpha),
    k("s", "S", 0x13, 0x1F, 4.15, 4.2, 1.0, 1.0, Alpha),
    k("d", "D", 0x04, 0x20, 5.15, 4.2, 1.0, 1.0, Alpha),
    k("f", "F", 0x06, 0x21, 6.15, 4.2, 1.0, 1.0, Alpha),
    k("g", "G", 0x07, 0x22, 7.15, 4.2, 1.0, 1.0, Alpha),
    k("h", "H", 0x08, 0x23, 8.15, 4.2, 1.0, 1.0, Alpha),
    k("j", "J", 0x0A, 0x24, 9.15, 4.2, 1.0, 1.0, Alpha),
    k("k", "K", 0x0B, 0x25, 10.15, 4.2, 1.0, 1.0, Alpha),
    k("l", "L", 0x0C, 0x26, 11.15, 4.2, 1.0, 1.0, Alpha),
    k("semi", ";", 0x30, 0x27, 12.15, 4.2, 1.0, 1.0, Alpha),
    k("quote", "'", 0x31, 0x28, 13.15, 4.2, 1.0, 1.0, Alpha),
    k("bslash", "\\", 0x2F, 0x2B, 14.15, 4.2, 1.0, 1.0, Alpha),
    k("kp4", "4", 0x59, 0x4B, 19.85, 4.2, 1.0, 1.0, Pad),
    k("kp5", "5", 0x5A, 0x4C, 20.85, 4.2, 1.0, 1.0, Pad),
    k("kp6", "6", 0x5B, 0x4D, 21.85, 4.2, 1.0, 1.0, Pad),
    k("g4", "G4", 0xB7, 0, 0.0, 5.2, 1.0, 1.0, G),
    k("lshift", "Shift", 0x69, 0x2A, 1.4, 5.2, 2.25, 1.0, Mod),
    k("z", "Z", 0x1A, 0x2C, 3.65, 5.2, 1.0, 1.0, Alpha),
    k("x", "X", 0x18, 0x2D, 4.65, 5.2, 1.0, 1.0, Alpha),
    k("c", "C", 0x03, 0x2E, 5.65, 5.2, 1.0, 1.0, Alpha),
    k("v", "V", 0x16, 0x2F, 6.65, 5.2, 1.0, 1.0, Alpha),
    k("b", "B", 0x02, 0x30, 7.65, 5.2, 1.0, 1.0, Alpha),
    k("n", "N", 0x0E, 0x31, 8.65, 5.2, 1.0, 1.0, Alpha),
    k("m", "M", 0x0D, 0x32, 9.65, 5.2, 1.0, 1.0, Alpha),
    k("comma", ",", 0x33, 0x33, 10.65, 5.2, 1.0, 1.0, Alpha),
    k("dot", ".", 0x34, 0x34, 11.65, 5.2, 1.0, 1.0, Alpha),
    k("slash", "/", 0x35, 0x35, 12.65, 5.2, 1.0, 1.0, Alpha),
    k("rshift", "Shift", 0x6D, 0x36, 13.65, 5.2, 2.75, 1.0, Mod),
    k("up", "↑", 0x4F, 0xE048, 17.65, 5.2, 1.0, 1.0, Arrow),
    k("kp1", "1", 0x56, 0x4F, 19.85, 5.2, 1.0, 1.0, Pad),
    k("kp2", "2", 0x57, 0x50, 20.85, 5.2, 1.0, 1.0, Pad),
    k("kp3", "3", 0x58, 0x51, 21.85, 5.2, 1.0, 1.0, Pad),
    k("kpenter", "Enter", 0x55, 0xE01C, 22.85, 5.2, 1.0, 2.0, Pad),
    k("g5", "G5", 0xB8, 0, 0.0, 6.2, 1.0, 1.0, G),
    k("lctrl", "Ctrl", 0x68, 0x1D, 1.4, 6.2, 1.5, 1.0, Mod),
    k("lwin", "Win", 0x6B, 0xE05B, 2.9, 6.2, 1.25, 1.0, Mod),
    k("lalt", "Alt", 0x6A, 0x38, 4.15, 6.2, 1.25, 1.0, Mod),
    k("space", "", 0x29, 0x39, 5.4, 6.2, 5.75, 1.0, Alpha),
    k("ralt", "AltGr", 0x6E, 0xE038, 11.15, 6.2, 1.25, 1.0, Mod),
    k("rwin", "Win", 0x6F, 0xE05C, 12.4, 6.2, 1.25, 1.0, Mod),
    k("menu", "Menu", 0x62, 0xE05D, 13.65, 6.2, 1.25, 1.0, Mod),
    k("rctrl", "Ctrl", 0x6C, 0xE01D, 14.9, 6.2, 1.5, 1.0, Mod),
    k("left", "←", 0x4D, 0xE04B, 16.65, 6.2, 1.0, 1.0, Arrow),
    k("down", "↓", 0x4E, 0xE050, 17.65, 6.2, 1.0, 1.0, Arrow),
    k("right", "→", 0x4C, 0xE04D, 18.65, 6.2, 1.0, 1.0, Arrow),
    k("kp0", "0", 0x5F, 0x52, 19.85, 6.2, 2.0, 1.0, Pad),
    k("kpdot", ".", 0x60, 0x53, 21.85, 6.2, 1.0, 1.0, Pad),
];

pub fn by_id(id: &str) -> Option<&'static Key> {
    KEYS.iter().find(|k| k.id == id)
}
pub fn index_of_scan(scan: u16) -> Option<usize> {
    if scan == 0 { None } else { KEYS.iter().position(|k| k.scan == scan) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    #[test]
    fn ids_leds_and_scans_are_unique() {
        let mut ids = HashSet::new();
        let mut leds = HashSet::new();
        let mut scans = HashSet::new();
        for k in KEYS {
            assert!(ids.insert(k.id), "id {}", k.id);
            assert!(leds.insert(k.led), "led {:02X}", k.led);
            if k.scan != 0 { assert!(scans.insert(k.scan), "scan {:04X}", k.scan); }
        }
    }
    #[test]
    fn keys_do_not_overlap() {
        for (i, a) in KEYS.iter().enumerate() {
            for b in &KEYS[i + 1..] {
                // The Enter bounding box legitimately covers the corner beside `\`.
                if a.id == "enter" || b.id == "enter" { continue; }
                let ox = (a.x + a.w).min(b.x + b.w) - a.x.max(b.x);
                let oy = (a.y + a.h).min(b.y + b.h) - a.y.max(b.y);
                assert!(ox < 0.01 || oy < 0.01, "{} overlaps {}", a.id, b.id);
            }
        }
    }
}
