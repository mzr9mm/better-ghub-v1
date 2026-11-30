//! Pure frame rendering. A frame holds one colour per entry of `layout::KEYS`.
use crate::layout::{Group, KEYS};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type Rgb = [u8; 3];
pub type Frame = Vec<Rgb>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Effect { Aurora, Plasma, Rain, Ember, Starlight, Breathing, Scanner, Wave, Cycle, Ripple, Reactive }

/// A key press seen by the keyboard hook: key index and the time in seconds.
pub type Press = (usize, f32);

pub fn black() -> Frame {
    vec![[0; 3]; KEYS.len()]
}

pub fn mix(a: Rgb, b: Rgb, t: f32) -> Rgb {
    let t = t.clamp(0.0, 1.0);
    std::array::from_fn(|i| (a[i] as f32 + (b[i] as f32 - a[i] as f32) * t).round() as u8)
}
pub fn scale(c: Rgb, s: f32) -> Rgb {
    mix([0; 3], c, s)
}
fn hue(h: f32) -> Rgb {
    let h = h.rem_euclid(1.0) * 6.0;
    std::array::from_fn(|i| {
        let k = (h + [0.0, 4.0, 2.0][i]).rem_euclid(6.0);
        ((((k - 3.0).abs() - 1.0).clamp(0.0, 1.0)) * 255.0) as u8
    })
}
fn smooth(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
fn hash(i: u32) -> f32 {
    let x = i.wrapping_mul(2654435761) ^ (i >> 3).wrapping_mul(0x85EB_CA6B);
    ((x >> 8) & 0xFFFF) as f32 / 65535.0
}

pub fn from_keys(m: &BTreeMap<String, Rgb>) -> Frame {
    KEYS.iter().map(|k| m.get(k.id).copied().unwrap_or([0; 3])).collect()
}

pub fn effect(e: Effect, t: f32, speed: u8, a: Rgb, b: Rgb, presses: &[Press], now: f32) -> Frame {
    let t = t * (0.25 + speed as f32 / 100.0 * 2.75);
    let life = 1.6 - speed as f32 / 100.0 * 1.1;
    KEYS.iter()
        .enumerate()
        .map(|(i, k)| {
            let (cx, cy) = (k.x + k.w / 2.0, k.y + k.h / 2.0);
            let (nx, ny) = (cx / 24.0, cy / 7.2);
            match e {
                Effect::Aurora => {
                    let w1 = (nx * 4.5 - t * 1.1 + (ny * 2.2).sin() * 0.6).sin() * 0.5 + 0.5;
                    let w2 = (nx * 3.0 + t * 0.7 + ny * 3.5).cos() * 0.5 + 0.5;
                    mix(mix([0, 255, 150], [0, 170, 255], w1), [140, 30, 255], w2 * 0.65)
                }
                Effect::Plasma => {
                    let v = (nx * 6.0 + t).sin() + (ny * 5.0 - t * 1.3).cos() + ((nx + ny) * 4.5 + t * 0.8).sin();
                    mix(a, b, v / 6.0 + 0.5)
                }
                Effect::Rain => {
                    let h = hash(cx.round() as u32 + 7);
                    let head = (t * (0.7 + h * 0.9) * 2.2 + h * 10.0).rem_euclid(11.0) - 1.5;
                    let d = head - cy;
                    if (0.0..0.7).contains(&d) { mix(a, [255; 3], 0.6) } else if (0.7..4.2).contains(&d) { scale(a, (1.0 - (d - 0.7) / 3.5).powi(2)) } else { scale(a, 0.05) }
                }
                Effect::Ember => {
                    let f = ((k.x * 3.1 + t * 4.2).sin() + (k.y * 2.5 - t * 5.5).cos() + (k.x * 1.3 - k.y * 1.7 + t * 3.0).sin()) / 3.0;
                    let h = (ny * 0.75 + 0.25 + f * 0.28).clamp(0.0, 1.0);
                    if h > 0.75 { mix([255, 100, 0], [255, 220, 70], (h - 0.75) * 4.0) } else if h > 0.35 { mix([150, 12, 0], [255, 100, 0], (h - 0.35) / 0.4) } else { mix([24, 3, 0], [150, 12, 0], h / 0.35) }
                }
                Effect::Starlight => {
                    let s = ((t * 2.0 + hash(k.led as u32) * 6.283).sin() * 0.5 + 0.5).powi(6);
                    mix(scale(b, 0.12), a, s)
                }
                Effect::Breathing => mix(a, b, (t * 1.4).sin() * 0.5 + 0.5),
                Effect::Scanner => {
                    let d = (nx - ((t * 1.5).sin() * 0.5 + 0.5)).abs();
                    mix(scale(b, 0.15), a, (1.0 - d / 0.2).clamp(0.0, 1.0).powi(2))
                }
                Effect::Wave => hue(nx - t * 0.25),
                Effect::Cycle => hue(t * 0.12),
                Effect::Ripple => {
                    let mut v: f32 = 0.0;
                    for &(p, at) in presses {
                        let age = now - at;
                        if age < 0.0 || age > life { continue; }
                        let q = &KEYS[p];
                        let d = ((cx - q.x - q.w / 2.0).powi(2) + (cy - q.y - q.h / 2.0).powi(2)).sqrt();
                        let ring = (1.0 - (d - age * 9.0 / life).abs() / 1.3).clamp(0.0, 1.0);
                        v = v.max(ring * (1.0 - age / life));
                    }
                    mix(scale(b, 0.18), a, v)
                }
                Effect::Reactive => {
                    let v = presses.iter().filter(|p| p.0 == i).map(|p| 1.0 - (now - p.1) / life).fold(0.0f32, f32::max);
                    mix(scale(b, 0.18), a, v)
                }
            }
        })
        // Coarser steps let more keys share one packet; invisible on LEDs.
        .map(|c: Rgb| std::array::from_fn(|i| (c[i].saturating_add(2)) & 0xFC))
        .collect()
}

/// Old CRT switching off: vertical collapse, horizontal collapse, then a fading centre dot.
pub fn crt_off(p: f32, base: &Frame) -> Frame {
    let (cx, cy) = (11.5, 4.7);
    KEYS.iter()
        .zip(base)
        .map(|(k, &c)| {
            let dx = (k.x + k.w / 2.0 - cx).abs() - k.w / 2.0 + 0.5;
            let dy = (k.y + k.h / 2.0 - cy).abs();
            if p < 0.4 {
                let t = p / 0.4;
                if dy <= 4.6 * (1.0 - t) + 0.5 { mix(c, [215, 250, 255], t * t) } else { [0; 3] }
            } else if p < 0.72 {
                let half = 12.5 * (1.0 - smooth((p - 0.4) / 0.32)) + 1.1;
                if dy <= 0.6 && dx <= half { [230, 252, 255] } else { [0; 3] }
            } else {
                let t = (p - 0.72) / 0.28;
                let d = (dx.max(0.0).powi(2) + dy * dy).sqrt();
                scale([255; 3], (1.0 - t).max(0.0).powf(2.2) * (1.0 - d / 1.7).max(0.0))
            }
        })
        .collect()
}

/// Soft bloom from the centre outward.
pub fn glow_on(p: f32, base: &Frame) -> Frame {
    KEYS.iter()
        .zip(base)
        .map(|(k, &c)| {
            let d = (((k.x - 11.0) / 14.0).powi(2) + ((k.y - 3.8) / 4.5).powi(2)).sqrt().min(1.0);
            scale(c, smooth(smooth(p) * 1.4 - d * 0.4))
        })
        .collect()
}

pub fn fade(p: f32, from: &Frame, to: &Frame) -> Frame {
    from.iter().zip(to).map(|(a, b)| mix(*a, *b, smooth(p))).collect()
}

pub const PRESETS: &[(&str, &str)] = &[
    ("signature", "My setup"),
    ("cyberpunk", "Night market"),
    ("synthwave", "Sunset grid"),
    ("arctic", "Glacier"),
    ("ember", "Forge"),
    ("matrix", "Phosphor"),
    ("studio", "Studio"),
    ("fps", "Shooter"),
];

pub fn preset(id: &str) -> BTreeMap<String, Rgb> {
    KEYS.iter()
        .map(|k| {
            let wasd = matches!(k.id, "w" | "a" | "s" | "d");
            let c: Rgb = match id {
                // Transcribed key by key from the owner's photo.
                "signature" => match (k.id, k.group) {
                    ("g2", _) | ("lalt" | "ralt", _) => [0, 255, 40],
                    (_, Group::G) => [255, 90, 0],
                    ("bksp" | "del", _) => [255, 0, 0],
                    ("lshift" | "rshift" | "lctrl" | "rctrl", _) => [225, 255, 0],
                    ("esc", _) => [215, 235, 255],
                    (_, Group::Fn) => [255, 0, 0],
                    ("space" | "tab" | "caps" | "enter" | "menu", _) => [0, 215, 255],
                    ("lwin" | "rwin", _) => [215, 235, 255],
                    ("numlk" | "kpdiv" | "kpmul" | "kpsub" | "kpadd" | "kpenter", _) => [0, 215, 255],
                    (_, Group::Num | Group::Nav | Group::Arrow) => [0, 215, 255],
                    (_, Group::Logo) => [0, 110, 255],
                    _ => [215, 235, 255],
                },
                "cyberpunk" => match k.group {
                    _ if wasd => [0, 240, 255],
                    Group::Arrow => [0, 240, 255],
                    Group::G | Group::Mod => [255, 15, 120],
                    Group::Pad | Group::Media | Group::Logo => [0, 180, 255],
                    _ => [255, 200, 0],
                },
                "synthwave" => {
                    let t = (k.y / 6.2).clamp(0.0, 1.0);
                    if t < 0.5 { mix([255, 30, 130], [130, 30, 255], t * 2.0) } else { mix([130, 30, 255], [0, 225, 255], t * 2.0 - 1.0) }
                }
                "arctic" => match k.group {
                    Group::Alpha | Group::Num => [205, 245, 255],
                    Group::Mod | Group::Fn => [40, 180, 255],
                    Group::G | Group::Logo => [0, 235, 255],
                    _ => [15, 50, 130],
                },
                "ember" => {
                    let d = (((k.x - 10.5) / 13.5).powi(2) + ((k.y - 3.8) / 3.8).powi(2)).sqrt().min(1.0);
                    if d < 0.5 { mix([255, 165, 15], [255, 60, 0], d * 2.0) } else { mix([255, 60, 0], [90, 8, 4], d * 2.0 - 1.0) }
                }
                "matrix" => {
                    if matches!(k.id, "esc" | "enter") || k.group == Group::G || wasd { [140, 255, 110] } else { [0, (110.0 + 100.0 * hash(k.led as u32)) as u8, 30] }
                }
                "studio" => match k.group {
                    Group::Alpha | Group::Num => [225, 200, 170],
                    Group::Mod | Group::Arrow => [190, 95, 25],
                    Group::G | Group::Logo => [0, 160, 210],
                    _ => [50, 46, 44],
                },
                "fps" => match k.id {
                    _ if wasd => [255, 15, 15],
                    "1" | "2" | "3" | "4" | "5" | "space" | "lshift" | "lctrl" => [255, 160, 0],
                    "q" | "e" | "r" | "f" | "g" => [255, 70, 70],
                    _ if k.group == Group::G => [255, 0, 120],
                    _ => [20, 10, 34],
                },
                _ => [0, 200, 255],
            };
            (k.id.to_string(), c)
        })
        .collect()
}

/// Packets for a frame, given what the keyboard currently shows. Returns (function, params).
pub fn packets(cur: &[Option<Rgb>], next: &Frame) -> Vec<(u8, [u8; 16])> {
    let mut groups: BTreeMap<Rgb, Vec<u8>> = BTreeMap::new();
    for (i, k) in KEYS.iter().enumerate() {
        if cur[i] != Some(next[i]) {
            let g = groups.entry(next[i]).or_default();
            g.push(k.led);
            if k.id == "bslash" {
                g.push(0x2E); // same key, ANSI zone id
            }
        }
    }
    let mut out = Vec::new();
    let mut singles: Vec<(u8, Rgb)> = Vec::new();
    for (c, leds) in groups {
        for chunk in leds.chunks(13) {
            if chunk.len() > 4 {
                let mut p = [0u8; 16];
                p[..3].copy_from_slice(&c);
                p[3..3 + chunk.len()].copy_from_slice(chunk);
                if chunk.len() < 13 {
                    p[3 + chunk.len()] = 0xFF;
                }
                out.push((6, p));
            } else {
                singles.extend(chunk.iter().map(|&l| (l, c)));
            }
        }
    }
    for chunk in singles.chunks(4) {
        let mut p = [0u8; 16];
        for (i, (l, c)) in chunk.iter().enumerate() {
            p[i * 4] = *l;
            p[i * 4 + 1..i * 4 + 4].copy_from_slice(c);
        }
        if chunk.len() < 4 {
            p[chunk.len() * 4] = 0xFF;
        }
        out.push((1, p));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unchanged_frame_sends_nothing() {
        let f = from_keys(&preset("signature"));
        let cur: Vec<_> = f.iter().copied().map(Some).collect();
        assert!(packets(&cur, &f).is_empty());
    }
    #[test]
    fn every_led_is_sent_once_on_a_full_frame() {
        let f = effect(Effect::Aurora, 3.0, 50, [0; 3], [0; 3], &[], 0.0);
        let mut seen = std::collections::HashSet::new();
        for (func, p) in packets(&vec![None; KEYS.len()], &f) {
            let leds: Vec<u8> = if func == 6 { p[3..].iter().copied().take_while(|&l| l != 0xFF).collect() } else { p.chunks(4).map(|c| c[0]).take_while(|&l| l != 0xFF).collect() };
            for l in leds { assert!(l == 0 || seen.insert(l), "{l:02X} twice"); }
        }
        assert_eq!(seen.len(), KEYS.len() + 1);
    }
    #[test]
    fn ripple_spreads_from_the_pressed_key() {
        let at = |id: &str| KEYS.iter().position(|k| k.id == id).unwrap();
        let f = |now: f32| effect(Effect::Ripple, 0.0, 45, [255; 3], [0, 110, 255], &[(at("f"), 0.0)], now);
        assert!(f(0.02)[at("f")][0] > 200, "starts on the key");
        assert!(f(0.02)[at("l")][0] < 20, "has not reached L yet");
        assert!(f(0.6)[at("l")][0] > 60, "reaches L five keys away");
        assert!(f(0.6)[at("f")][0] < 20, "has left the key");
        assert!(f(3.0).iter().all(|c| c[0] < 20), "ends");
    }
    #[test]
    fn crt_ends_black_and_glow_ends_full() {
        let f = from_keys(&preset("signature"));
        assert_eq!(crt_off(1.0, &f), black());
        assert_eq!(glow_on(1.0, &f), f);
    }
}
