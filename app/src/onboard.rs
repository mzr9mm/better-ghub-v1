//! G915 onboard profile memory (feature 0x8100, profile format 4).
//!
//! What can be stored: G-key assignments and whole-board effects. The custom per-key colour map is
//! kept by the firmware outside these sectors (the profile only says "play the custom map"), so it
//! can be selected here but not rewritten.
use crate::g915::{F_ONBOARD, G915};
use crate::hidpp::PpError;
use serde::{Deserialize, Serialize};

pub const SECTOR: usize = 255;
const GKEYS: usize = 32;
const GKEYS_SHIFT: usize = 96;
const LIGHTS: usize = 208;
const EFFECT_LEN: usize = 11;

pub fn crc(b: &[u8]) -> u16 {
    b.iter().fold(0xFFFF, |mut c, &x| {
        c ^= (x as u16) << 8;
        for _ in 0..8 { c = if c & 0x8000 != 0 { c << 1 ^ 0x1021 } else { c << 1 }; }
        c
    })
}
pub fn valid(s: &[u8]) -> bool {
    s.len() == SECTOR && crc(&s[..SECTOR - 2]) == u16::from_be_bytes([s[SECTOR - 2], s[SECTOR - 1]])
}
fn seal(s: &mut [u8]) {
    let c = crc(&s[..SECTOR - 2]).to_be_bytes();
    s[SECTOR - 2..].copy_from_slice(&c);
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Binding { pub modifiers: u8, pub usage: u8 }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BoardLight { pub effect: u8, pub name: String, pub color: [u8; 3], pub period_ms: u16, pub intensity: u8 }

#[derive(Debug, Clone, Serialize)]
pub struct Slot {
    pub index: u8,
    pub enabled: bool,
    pub valid: bool,
    pub gkeys: Vec<Option<Binding>>,
    pub light: BoardLight,
    pub logo: BoardLight,
    pub dim_secs: u16,
    pub off_secs: u16,
}

fn light(b: &[u8]) -> BoardLight {
    let be = |i: usize| u16::from_be_bytes([b[i], b[i + 1]]);
    let (name, color, period_ms, intensity) = match b[0] {
        0x00 => ("Off", [0; 3], 0, 0),
        0x01 => ("Static", [b[1], b[2], b[3]], 0, 100),
        0x03 => ("Colour cycle", [0; 3], be(6), b[8]),
        0x04 => ("Wave", [0; 3], (b[10] as u16) << 8 | b[7] as u16, b[9]),
        0x0A => ("Breathing", [b[1], b[2], b[3]], be(4), b[7]),
        0x0B => ("Ripple", [b[1], b[2], b[3]], be(5), 100),
        0x0C => ("Custom per-key map", [0; 3], 0, b[8]),
        _ => ("Unknown", [0; 3], 0, 0),
    };
    BoardLight { effect: b[0], name: name.into(), color, period_ms, intensity }
}

pub fn decode(index: u8, enabled: bool, s: &[u8]) -> Slot {
    let gkeys = (0..5)
        .map(|i| {
            let b = &s[GKEYS + i * 4..GKEYS + i * 4 + 4];
            (b[0] == 0x80 && b[1] == 0x02).then(|| Binding { modifiers: b[2], usage: b[3] })
        })
        .collect();
    Slot {
        index,
        enabled,
        valid: valid(s),
        gkeys,
        logo: light(&s[LIGHTS..]),
        light: light(&s[LIGHTS + EFFECT_LEN..]),
        dim_secs: u16::from_le_bytes([s[28], s[29]]),
        off_secs: u16::from_le_bytes([s[30], s[31]]),
    }
}

/// Requested changes to a slot; everything else in the sector is preserved byte for byte.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Edit {
    pub gkeys: Option<Vec<Option<Binding>>>,
    /// 0 off, 1 static, 3 cycle, 10 breathing, 12 custom map
    pub effect: Option<u8>,
    pub color: [u8; 3],
    pub period_ms: u16,
    pub dim_secs: Option<u16>,
    pub off_secs: Option<u16>,
}

pub fn encode(orig: &[u8], e: &Edit) -> Result<Vec<u8>, String> {
    if !valid(orig) { return Err("The stored profile fails its checksum; refusing to edit it.".into()); }
    let mut s = orig.to_vec();
    if let Some(g) = &e.gkeys {
        for (i, b) in g.iter().take(5).enumerate() {
            let v = match b { Some(b) => [0x80, 0x02, b.modifiers, b.usage], None => [0x90, 0x00, 0x00, 0x00] };
            for base in [GKEYS, GKEYS_SHIFT] {
                // The shifted layer mirrors the base one only where the profile uses it.
                if base == GKEYS || s[base + i * 4] != 0xFF { s[base + i * 4..base + i * 4 + 4].copy_from_slice(&v); }
            }
        }
    }
    if let Some(fx) = e.effect {
        let p = e.period_ms.clamp(500, 20_000).to_be_bytes();
        for (zone, full) in [(0usize, true), (1, true), (2, false), (3, false)] {
            let keys = zone % 2 == 1;
            let lvl = if full { 100 } else { 50 };
            let mut b = [0u8; EFFECT_LEN];
            // The logo has no custom map: it keeps its current entry.
            if fx == 0x0C && !keys { continue; }
            b[0] = fx;
            match fx {
                0x00 => {}
                0x01 => b[1..4].copy_from_slice(&e.color.map(|c| if full { c } else { c / 2 })),
                0x03 => { b[6..8].copy_from_slice(&p); b[8] = lvl; }
                0x0A => { b[1..4].copy_from_slice(&e.color); b[4..6].copy_from_slice(&p); b[7] = lvl; }
                0x0C => { b[7] = 0x20; b[8] = if full { 100 } else { 25 }; }
                _ => return Err(format!("effect {fx} cannot be stored")),
            }
            let at = LIGHTS + zone * EFFECT_LEN;
            s[at..at + EFFECT_LEN].copy_from_slice(&b);
        }
    }
    if let Some(v) = e.dim_secs { s[28..30].copy_from_slice(&v.to_le_bytes()); }
    if let Some(v) = e.off_secs { s[30..32].copy_from_slice(&v.to_le_bytes()); }
    seal(&mut s);
    Ok(s)
}

impl G915 {
    pub fn read_sector(&self, sector: u16) -> Result<Vec<u8>, PpError> {
        let mut out = vec![0u8; SECTOR];
        let mut off = 0;
        loop {
            let o = off.min(SECTOR - 16);
            let (s, b) = (sector.to_be_bytes(), (o as u16).to_be_bytes());
            let mut r = self.call(F_ONBOARD, 5, &[s[0], s[1], b[0], b[1]]);
            for _ in 0..3 {
                if matches!(r, Err(PpError::Timeout)) { r = self.call(F_ONBOARD, 5, &[s[0], s[1], b[0], b[1]]); }
            }
            out[o..o + 16].copy_from_slice(&r?);
            if o == SECTOR - 16 { return Ok(out); }
            off += 16;
        }
    }

    /// All user sectors, read twice and required to match.
    pub fn backup(&self) -> Result<Vec<Vec<u8>>, String> {
        (0..16u16)
            .map(|s| {
                let a = self.read_sector(s).map_err(|e| e.to_string())?;
                let b = self.read_sector(s).map_err(|e| e.to_string())?;
                if a != b { return Err(format!("sector {s} read differently twice")); }
                Ok(a)
            })
            .collect()
    }

    pub fn slots(&self) -> Result<Vec<Slot>, PpError> {
        let dir = self.read_sector(0)?;
        (0..3u8).map(|i| Ok(decode(i, dir[i as usize * 4 + 2] == 1, &self.read_sector(i as u16 + 1)?))).collect()
    }

    /// Writes one sector and reads it back. Only profile sectors 1-3 are ever written.
    pub fn write_sector(&self, sector: u16, data: &[u8]) -> Result<(), String> {
        if !(1..=3).contains(&sector) || !valid(data) { return Err("refusing to write an invalid profile".into()); }
        let e = |e: PpError| e.to_string();
        let s = sector.to_be_bytes();
        let n = (SECTOR as u16).to_be_bytes();
        self.call(F_ONBOARD, 6, &[s[0], s[1], 0, 0, n[0], n[1]]).map_err(e)?;
        for c in data.chunks(16) {
            self.call(F_ONBOARD, 7, c).map_err(e)?;
        }
        self.call(F_ONBOARD, 8, &[]).map_err(e)?;
        if self.read_sector(sector).map_err(e)? != data { return Err("the keyboard did not store what was sent".into()); }
        Ok(())
    }

    pub fn active_slot(&self) -> Result<u8, PpError> {
        self.call(F_ONBOARD, 4, &[]).map(|r| r[1].saturating_sub(1).min(2))
    }
    pub fn set_active_slot(&self, i: u8) -> Result<(), PpError> {
        self.call(F_ONBOARD, 3, &[0, i.min(2) + 1]).map(|_| ())
    }
    pub fn host_mode(&self) -> Result<bool, PpError> {
        self.call(F_ONBOARD, 2, &[]).map(|r| r[0] == 2)
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    /// Slot 1 exactly as read from the owner's keyboard on 2026-11-30.
    const SLOT1: &str = "01000000000000000000000000000000 0000FFFFFFFFFFFFFFFFFFFF78007800 80020329900000008002003C8002003D 8002003E900DFF01900DFF02900DFF03 FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF 80020329900000008002003C8002003D 8002003E900DFF01900DFF02900DFF03 FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF 500052004F00460049004C0045005F00 4E0041004D0045005F00440045004600 410055004C0054000000000000000000 030000000000083464 00000C00000000 000020640000030000000088083432 00 000C00000000000020190000 00C617";
    fn slot1() -> Vec<u8> {
        let h: String = SLOT1.split_whitespace().collect();
        (0..h.len() / 2).map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).unwrap()).collect()
    }
    #[test]
    fn decodes_the_real_slot() {
        let s = slot1();
        assert!(valid(&s));
        let d = decode(0, true, &s);
        assert_eq!(d.gkeys[0], Some(Binding { modifiers: 3, usage: 0x29 }));
        assert_eq!(d.gkeys[1], None);
        assert_eq!((d.light.effect, d.light.intensity), (0x0C, 100));
        assert_eq!((d.logo.effect, d.logo.period_ms), (0x03, 2100));
        assert_eq!((d.dim_secs, d.off_secs), (120, 120));
    }
    #[test]
    fn empty_edit_is_byte_identical() {
        let s = slot1();
        assert_eq!(encode(&s, &Edit::default()).unwrap(), s);
        let same = Edit { gkeys: Some(decode(0, true, &s).gkeys), ..Default::default() };
        assert_eq!(encode(&s, &same).unwrap(), s);
    }
    #[test]
    fn edits_reseal_and_corrupt_input_is_refused() {
        let s = slot1();
        let e = encode(&s, &Edit { effect: Some(1), color: [255, 0, 0], ..Default::default() }).unwrap();
        assert!(valid(&e));
        assert_eq!(decode(0, true, &e).light.color, [255, 0, 0]);
        let mut bad = s.clone();
        bad[40] ^= 1;
        assert!(encode(&bad, &Edit::default()).is_err());
    }
}
