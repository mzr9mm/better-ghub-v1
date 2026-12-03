//! Pure frame rendering. A frame holds one colour per entry of `layout::KEYS`.
use crate::layout::{Group, KEYS};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type Rgb = [u8; 3];
pub type Frame = Vec<Rgb>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Effect { Aurora, Plasma, Rain, Ember, Starlight, Breathing, Scanner, Wave, Cycle, Ripple, Reactive, Nebula, Shockwave, Water, Lightning, Fireworks, Gravity, Heat, Comet, Energy }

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

/// How long key presses are remembered for the effects that look back.
pub const PRESS_MEMORY: f32 = 20.0;

impl Effect {
    /// Answers to key presses, so it can also be laid over another picture.
    pub fn interactive(self) -> bool {
        use Effect::*;
        matches!(self, Ripple | Reactive | Shockwave | Water | Lightning | Fireworks | Gravity | Heat | Comet | Energy)
    }
}

fn center(i: usize) -> (f32, f32) { let k = &KEYS[i]; (k.x + k.w / 2.0, k.y + k.h / 2.0) }
/// A key and its mirror images behind the four edges, which is what makes waves bounce.
fn images(i: usize) -> [(f32, f32, f32); 5] {
    let (x, y) = center(i);
    [(x, y, 1.0), (-x, y, 0.6), (48.0 - x, y, 0.6), (x, 1.6 - y, 0.6), (x, 14.4 - y, 0.6)]
}
pub fn screen(a: Rgb, b: Rgb) -> Rgb { std::array::from_fn(|i| 255 - ((255 - a[i] as u16) * (255 - b[i] as u16) / 255) as u8) }

/// The whole picture: colours or animation, with the key-press layer on top.
pub fn render(l: &crate::config::Lighting, t: f32, presses: &[Press], now: f32) -> Frame {
    use crate::config::LightMode;
    let base = match l.mode {
        LightMode::Keys => from_keys(&l.keys),
        LightMode::Effect => effect(l.effect, t, l.speed, l.a, l.b, presses, now),
        LightMode::Onboard => from_keys(&preset("signature")),
        LightMode::Off => return black(),
    };
    match l.overlay.filter(|o| o.interactive()) {
        Some(o) if l.mode != LightMode::Onboard => {
            let top = effect(o, t, l.speed, l.a, [0; 3], presses, now);
            base.into_iter().zip(top).map(|(a, b)| screen(scale(a, 1.0 - b.iter().max().map_or(0.0, |m| *m as f32 / 255.0) * 0.55), b)).collect()
        }
        _ => base,
    }
}

/// A four second loop with pretend typing, for the gallery: 40 frames of 3 bytes per key.
pub fn loop_frames(l: &crate::config::Lighting) -> Vec<u8> {
    const TYPED: [(&str, f32); 14] = [("f", 0.2), ("j", 0.45), ("e", 0.8), ("k", 1.0), ("kp5", 1.4), ("a", 1.7), ("s", 1.85), ("d", 2.0), ("f5", 2.4), ("l", 2.6), ("o", 2.75), ("v", 3.1), ("home", 3.4), ("q", 3.7)];
    let key = |id: &str| KEYS.iter().position(|k| k.id == id).unwrap_or(0);
    let presses: Vec<Press> = [-4.0f32, 0.0].iter().flat_map(|o| TYPED.iter().map(move |(id, at)| (key(id), at + o))).collect();
    (0..40).flat_map(|n| { let now = n as f32 * 0.1; let seen: Vec<Press> = presses.iter().copied().filter(|p| p.1 <= now).collect(); render(l, 20.0 + now, &seen, now).concat() }).collect()
}

pub fn effect(e: Effect, t: f32, speed: u8, a: Rgb, b: Rgb, presses: &[Press], now: f32) -> Frame {
    let t = t * (0.25 + speed as f32 / 100.0 * 2.75);
    let life = 1.6 - speed as f32 / 100.0 * 1.1;
    // About 9 keys a second fills the board.
    let charge = (presses.iter().map(|p| now - p.1).filter(|g| (0.0..4.0).contains(g)).map(|g| 1.0 - g / 4.0).sum::<f32>() / 18.0).min(1.0);
    let stars: Vec<(f32, f32)> = if e != Effect::Gravity { vec![] } else {
        (0..34u32).map(|s| {
            let (mut x, mut y) = ((hash(s * 13 + 5) * 24.0 + t * (0.5 + hash(s) * 0.9)).rem_euclid(24.0), 0.8 + hash(s * 7 + 3) * 5.8 + (t * 0.7 + s as f32).sin() * 0.4);
            for &(p, at) in presses {
                let age = now - at;
                if !(0.0..2.6).contains(&age) { continue; }
                let (wx, wy) = center(p);
                let d = ((x - wx).powi(2) + (y - wy).powi(2)).sqrt();
                // Falls in on a spiral, then is let go.
                let pull = (age / 2.6 * std::f32::consts::PI).sin() * (1.0 - d / 10.0).clamp(0.0, 1.0) * 0.92;
                let spin = pull * 1.6;
                let (ox, oy) = ((x - wx) * (1.0 - pull), (y - wy) * (1.0 - pull));
                x = wx + ox * spin.cos() - oy * spin.sin();
                y = wy + ox * spin.sin() + oy * spin.cos();
            }
            (x, y)
        }).collect()
    };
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
                Effect::Nebula => {
                    let cloud = (nx * 3.1 + t * 0.35).sin() * (ny * 2.3 - t * 0.22).cos() + ((nx * 5.3 - ny * 3.7) + t * 0.5).sin() * 0.6;
                    let star = ((t * 1.3 + hash(k.led as u32 + 31) * 6.283).sin() * 0.5 + 0.5).powi(14) * hash(k.led as u32 + 77);
                    mix(scale(mix(a, b, cloud * 0.4 + 0.5), 0.10 + 0.34 * (cloud * 0.5 + 0.5).clamp(0.0, 1.0)), [225, 235, 255], star)
                }
                Effect::Shockwave => {
                    // Rings bounce once off every edge; where two meet they add up and turn towards white.
                    let (mut v, mut n) = (0.0f32, 0);
                    for &(p, at) in presses {
                        let age = now - at;
                        if !(0.0..1.8).contains(&age) { continue; }
                        for (sx, sy, loss) in images(p) {
                            let d = ((cx - sx).powi(2) + (cy - sy).powi(2)).sqrt();
                            let ring = (1.0 - (d - age * (9.0 + speed as f32 * 0.12)).abs() / 1.15).clamp(0.0, 1.0) * (1.0 - age / 1.8) * loss;
                            if ring > 0.05 { n += 1; }
                            v += ring;
                        }
                    }
                    mix(mix(scale(b, 0.14), a, v), [255; 3], if n > 1 { (v - 0.75) * 0.9 } else { 0.0 })
                }
                Effect::Water => {
                    let mut h = ((nx * 5.0 + t * 0.6).sin() + (ny * 4.0 - t * 0.5).sin()) * 0.08;
                    for &(p, at) in presses {
                        let age = now - at;
                        if !(0.0..2.4).contains(&age) { continue; }
                        for (sx, sy, loss) in images(p) {
                            let d = ((cx - sx).powi(2) + (cy - sy).powi(2)).sqrt();
                            let front = age * (5.0 + speed as f32 * 0.08);
                            if d > front { continue; }
                            h += ((front - d) * 2.1).sin() * (-(front - d) * 0.45).exp() * (1.0 - age / 2.4) * loss;
                        }
                    }
                    let c = mix(scale(b, 0.35), a, (h + 0.35) * 0.8);
                    mix(c, [235, 250, 255], (h - 0.55) * 1.1)
                }
                Effect::Lightning => {
                    let mut v = 0.0f32;
                    let mut before: Option<usize> = None;
                    for (j, &(p, at)) in presses.iter().enumerate() {
                        let age = now - at;
                        if !(0.0..0.55).contains(&age) { continue; }
                        let fade = 1.0 - age / 0.55;
                        let (x0, y0) = center(p);
                        if p == i { v = v.max(fade); }
                        // To the key before it, or somewhere far off when it stands alone.
                        let h = hash((at * 97.0) as u32);
                        let (x1, y1) = match before { Some(q) => center(q), None => (if x0 < 12.0 { x0 + 4.0 + 6.0 * h } else { x0 - 4.0 - 6.0 * h }, 1.0 + 5.2 * hash((at * 53.0) as u32)) };
                        before = Some(p);
                        let (dx, dy) = (x1 - x0, y1 - y0);
                        let len2 = (dx * dx + dy * dy).max(0.01);
                        let u = ((cx - x0) * dx + (cy - y0) * dy) / len2;
                        if !(0.0..=1.0).contains(&u) { continue; }
                        let step = (now * 18.0) as u32;
                        let jag = (hash((u * 7.0) as u32 * 31 + step * 17 + j as u32) - 0.5) * 1.7;
                        let off = ((cx - x0) * dy - (cy - y0) * dx) / len2.sqrt();
                        v = v.max((1.0 - (off - jag).abs() / 0.75).clamp(0.0, 1.0) * fade);
                    }
                    mix(mix(scale(b, 0.10), a, v * 1.4), [255; 3], (v - 0.6) * 1.8)
                }
                Effect::Fireworks => {
                    let mut c = scale(b, 0.06);
                    for &(p, at) in presses {
                        let age = now - at;
                        if !(0.0..1.7).contains(&age) { continue; }
                        let (x0, y0) = center(p);
                        let top = 1.2 + hash((at * 71.0) as u32) * 1.2;
                        let seed = (at * 211.0) as u32;
                        let tint = hue(hash(seed));
                        if age < 0.3 {
                            let y = y0 + (top - y0) * smooth(age / 0.3);
                            c = screen(c, scale([255, 220, 150], (1.0 - (cx - x0).abs() / 0.7 - (cy - y).abs() / 0.9).clamp(0.0, 1.0)));
                        } else {
                            let e = age - 0.3;
                            for s in 0..12u32 {
                                let ang = s as f32 / 12.0 * 6.283 + hash(seed + s) * 0.4;
                                let r = (1.0 - (-e * 2.6).exp()) * (2.6 + hash(seed + s + 40) * 1.6);
                                let (px, py) = (x0 + ang.cos() * r, top + ang.sin() * r * 0.75 + e * e * 1.5);
                                let d = (cx - px).powi(2) + (cy - py).powi(2);
                                c = screen(c, scale(mix(tint, a, 0.25), (1.0 - d / 0.9).clamp(0.0, 1.0) * (1.0 - e / 1.4)));
                            }
                        }
                    }
                    c
                }
                Effect::Gravity => {
                    let mut v = 0.0f32;
                    for &(x, y) in &stars { v += (1.0 - ((cx - x).powi(2) + (cy - y).powi(2)) / 0.75).clamp(0.0, 1.0); }
                    mix(mix(scale(b, 0.12), a, v * 0.8), [255; 3], (v - 1.2) * 0.5)
                }
                Effect::Heat => {
                    let mut h = 0.0f32;
                    for &(p, at) in presses {
                        let age = now - at;
                        if !(0.0..PRESS_MEMORY).contains(&age) { continue; }
                        let (x, y) = center(p);
                        let d2 = (cx - x).powi(2) + (cy - y).powi(2);
                        if d2 > 9.0 { continue; }
                        // Soaks outwards as it cools.
                        let wide = 0.5 + age * 0.22;
                        h += (-d2 / (2.0 * wide)).exp() * (-age / (4.5 - speed as f32 * 0.03)).exp() * (1.0 - age / PRESS_MEMORY) * 0.55;
                    }
                    let h = h.min(1.0);
                    if h > 0.66 { mix([255, 120, 0], [255, 250, 210], (h - 0.66) * 2.9) } else if h > 0.33 { mix([200, 0, 30], [255, 120, 0], (h - 0.33) * 3.0) } else { mix(scale(b, 0.16), [200, 0, 30], h * 3.0) }
                }
                Effect::Comet => {
                    // Flies from key to key; the tail is where it was a moment ago.
                    let mut v = 0.0f32;
                    let tail = 0.9 - speed as f32 * 0.005;
                    for s in 0..10 {
                        let when = now - s as f32 / 10.0 * tail;
                        let Some(j) = presses.iter().rposition(|p| p.1 <= when) else { continue };
                        if when - presses[j].1 > 2.5 { continue; }
                        let (x1, y1) = center(presses[j].0);
                        let (x0, y0) = if j > 0 { center(presses[j - 1].0) } else { (x1, y1) };
                        let u = smooth(((when - presses[j].1) / 0.16).min(1.0));
                        let (x, y) = (x0 + (x1 - x0) * u, y0 + (y1 - y0) * u);
                        let rest = (1.0 - (now - presses[j].1) / 2.5).clamp(0.0, 1.0);
                        v = v.max((1.0 - ((cx - x).powi(2) + (cy - y).powi(2)) / 1.5).clamp(0.0, 1.0) * (1.0 - s as f32 / 10.0) * rest);
                    }
                    mix(mix(scale(b, 0.12), a, v * 1.5), [255; 3], (v - 0.7) * 2.2)
                }
                Effect::Energy => {
                    let fill = charge * 13.0;
                    let edge = (cx - 12.0).abs() + (t * 4.0 + cy * 1.4).sin() * 0.7 * charge;
                    let v = if charge > 0.0 { ((fill - edge) / 2.0 + 0.5).clamp(0.0, 1.0) } else { 0.0 };
                    let c = mix(a, [255; 3], (charge - 0.75) * 2.0 * ((t * 9.0 + cx * 1.1).sin() * 0.5 + 0.5));
                    mix(scale(b, 0.14), c, v * (0.55 + 0.45 * charge))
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

/// Game mode on, about 2 s: the engine revs up the F row like a rev counter, launches in a white-hot
/// streak across the board, and the finish explodes out of WASD before settling into the lighting.
pub fn game_on(p: f32, base: &Frame) -> Frame {
    let (wx, wy) = (4.4, 4.2); // WASD
    KEYS.iter()
        .zip(base)
        .enumerate()
        .map(|(i, (k, &c))| {
            let (cx, cy) = (k.x + k.w / 2.0, k.y + k.h / 2.0);
            let row = (cy.max(0.0) as u32).min(7);
            if p < 0.3 {
                // Rev counter: the top two rows fill left to right, green to red, with a gear-shift dip.
                let t = p / 0.3;
                let rev = if t < 0.55 { smooth(t / 0.55) * 0.75 } else if t < 0.65 { 0.75 - (t - 0.55) * 3.0 } else { 0.45 + smooth((t - 0.65) / 0.35) * 0.6 };
                let idle = 0.10 + 0.08 * ((p * 90.0).sin() * 0.5 + 0.5);
                if cy < 2.2 {
                    let f = cx / 24.0;
                    let col = if f < 0.5 { mix([0, 255, 60], [255, 210, 0], f * 2.0) } else { mix([255, 210, 0], [255, 20, 0], (f - 0.5) * 2.0) };
                    if f <= rev { col } else { scale([255, 30, 0], idle * 0.6) }
                } else {
                    scale([255, 25, 0], idle)
                }
            } else if p < 0.55 {
                // Launch: a jagged white-hot front tears left to right, a fire trail behind it.
                let t = (p - 0.3) / 0.25;
                let front = -3.0 + 32.0 * t + (hash(row * 7 + 3) - 0.5) * 3.0;
                let d = front - cx;
                if d < 0.0 { [0; 3] } else if d < 0.8 { [255, 245, 225] } else if d < 3.5 { mix([255, 200, 60], [255, 70, 0], (d - 0.8) / 2.7) } else { scale([255, 30, 0], (1.0 - (d - 3.5) / 8.0).max(0.0) * 0.8) }
            } else {
                // Explosion from WASD: a flash, a ring of fire running out, sparks, then the game lighting.
                let t = (p - 0.55) / 0.45;
                let d = (((cx - wx) / 1.0).powi(2) + ((cy - wy) / 0.8).powi(2)).sqrt();
                let r = 26.0 * t.powf(0.6);
                let ring = (1.0 - (d - r).abs() / 3.2).max(0.0);
                let inside = if d < r { (1.0 - t * 0.8).max(0.0) } else { 0.0 };
                let flick = hash(i as u32 * 13 + (p * 40.0) as u32);
                let ember = if flick > 0.6 { mix([255, 70, 0], [255, 230, 90], (flick - 0.6) * 2.5) } else { mix([200, 20, 0], [90, 5, 0], flick) };
                let mut fx = mix(scale(ember, inside), mix([255, 120, 0], [255, 250, 200], ring), ring);
                if t < 0.12 { fx = mix(fx, [255, 255, 255], (1.0 - t / 0.12) * (1.0 - d / 10.0).max(0.0)); }
                mix(fx, c, smooth((t - 0.6) / 0.4))
            }
        })
        .collect()
}

/// Game mode's own look: every key white at half strength, the keys it turns off red.
pub fn game_mode(blocked: &[String]) -> Frame {
    KEYS.iter().map(|k| if blocked.iter().any(|b| b == k.id) { [255, 0, 0] } else { [128, 128, 128] }).collect()
}

/// Game mode off, about 1.6 s: a chequered flag waves across the board, the smoke clears to dark,
/// and the lighting comes back.
pub fn game_off(p: f32, from: &Frame, base: &Frame) -> Frame {
    KEYS.iter()
        .zip(from.iter().zip(base))
        .map(|(k, (&a, &c))| {
            let (cx, cy) = (k.x + k.w / 2.0, k.y + k.h / 2.0);
            if p < 0.55 {
                let t = p / 0.55;
                // The flag sweeps in from the right and ripples.
                let edge = 26.0 - 30.0 * smooth(t * 1.3);
                if cx < edge { return scale(a, 0.25 + 0.75 * (1.0 - t)); }
                let wave = ((cx * 0.45) - p * 28.0).sin() * 0.7;
                let cell = ((cx / 1.6).floor() as i32 + ((cy + wave) / 1.3).floor() as i32).rem_euclid(2);
                let shade = 0.55 + 0.45 * ((cx * 0.45) - p * 28.0).cos();
                if cell == 0 { scale([255, 255, 255], shade) } else { [0; 3] }
            } else if p < 0.75 {
                // Smoke: grey clearing from the left.
                let t = (p - 0.55) / 0.2;
                let s = (1.0 - t) * (0.25 + 0.2 * hash((cx * 3.0) as u32 + (cy * 31.0) as u32));
                scale([200, 205, 215], s)
            } else {
                let t = (p - 0.75) / 0.25;
                let d = ((cx - 12.0) / 14.0).abs();
                scale(c, smooth(t * 1.5 - d * 0.5))
            }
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
    ("deepspace", "Deep space"),
    ("aurorakeys", "Northern lights"),
    ("sunset", "Sunset"),
    ("mint", "Mint"),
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
                "deepspace" => match k.id {
                    "f1" | "f2" | "f3" | "f4" | "f5" | "f6" | "f7" | "f8" => [0, 190, 255],
                    "f9" | "f10" | "f11" | "f12" | "esc" => [255, 150, 30],
                    "space" | "lshift" | "lctrl" | "lalt" => [90, 130, 255],
                    "q" | "w" | "s" | "d" | "a" => [130, 90, 255],
                    _ if k.group == Group::G || k.group == Group::Logo => [0, 190, 255],
                    _ => [8, 14, 44],
                },
                "aurorakeys" => mix(mix([0, 255, 150], [0, 150, 255], (k.x * 0.35 - k.y * 0.5).sin() * 0.5 + 0.5), [150, 40, 255], ((k.x * 0.4).sin() * 0.5 + 0.5) * (k.y / 7.0)),
                "sunset" => { let t = (k.y / 6.4).clamp(0.0, 1.0); if t < 0.5 { mix([255, 190, 60], [255, 70, 70], t * 2.0) } else { mix([255, 70, 70], [90, 20, 110], t * 2.0 - 1.0) } }
                "mint" => match k.group { Group::Alpha => [170, 255, 215], Group::Mod | Group::Fn => [0, 200, 140], _ => [10, 110, 90] },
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
    #[test]
    fn game_mode_is_half_white_with_red_blocked_keys() {
        let f = game_mode(&["g1".into(), "lwin".into()]);
        let at = |id: &str| f[KEYS.iter().position(|k| k.id == id).unwrap()];
        assert_eq!((at("g1"), at("lwin"), at("a"), at("g2")), ([255, 0, 0], [255, 0, 0], [128, 128, 128], [128, 128, 128]));
    }
    #[test]
    fn game_animations_cover_every_key() {
        let base: Frame = KEYS.iter().map(|_| [10, 200, 120]).collect();
        for i in 0..=40 {
            let p = i as f32 / 40.0;
            assert_eq!(game_on(p, &base).len(), KEYS.len());
            assert_eq!(game_off(p, &base, &base).len(), KEYS.len());
        }
        assert_eq!(game_on(1.0, &base), base);
        assert_eq!(game_off(1.0, &base, &base), base);
    }

    /// Draws both game animations as a contact sheet (PPM) to look at: `cargo test game_sheet -- --ignored`.
    #[test]
    #[ignore]
    fn game_sheet() {
        let base: Frame = KEYS.iter().map(|k| if matches!(k.id, "w" | "a" | "s" | "d") { [255, 40, 20] } else { [0, 160, 255] }).collect();
        let (sc, fw, fh, cols) = (14.0f32, 350usize, 120usize, 4usize);
        let frames: Vec<Frame> = (0..12).map(|i| game_on(i as f32 / 11.0, &base)).chain((0..8).map(|i| game_off(i as f32 / 7.0, &base, &base))).collect();
        let rows = frames.len().div_ceil(cols);
        let (w, h) = (fw * cols, fh * rows);
        let mut img = vec![20u8; w * h * 3];
        for (n, f) in frames.iter().enumerate() {
            let (ox, oy) = ((n % cols) * fw + 5, (n / cols) * fh + 8);
            for (k, c) in KEYS.iter().zip(f) {
                let (x0, y0) = (ox + ((k.x + 0.2) * sc) as usize, oy + ((k.y + 0.3) * sc) as usize);
                for y in y0..y0 + ((k.h * sc) as usize).saturating_sub(2) { for x in x0..x0 + ((k.w * sc) as usize).saturating_sub(2) {
                    if x < w && y < h { img[(y * w + x) * 3..(y * w + x) * 3 + 3].copy_from_slice(c); }
                } }
            }
        }
        let out = std::env::var("SHEET").unwrap_or("game_sheet.ppm".into());
        let mut b = format!("P6 {w} {h} 255
").into_bytes(); b.extend(img);
        std::fs::write(out, b).unwrap();
    }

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
    fn interactive_effects_answer_a_press_and_calm_down() {
        use Effect::*;
        let at = KEYS.iter().position(|k| k.id == "g").unwrap();
        let sum = |f: &Frame| f.iter().map(|c| c.iter().map(|v| *v as u32).sum::<u32>()).sum::<u32>();
        let f = |e, p: &[Press], now| effect(e, 5.0, 45, [0, 200, 255], [30, 0, 60], p, now);
        for e in [Ripple, Reactive, Shockwave, Water, Lightning, Fireworks, Heat, Comet, Energy, Gravity] {
            let calm = f(e, &[], 10.0);
            assert!([0.1f32, 0.5, 1.0].iter().any(|d| f(e, &[(at, 9.0)], 9.0 + d) != calm), "{e:?} ignores a press");
            assert!(f(e, &[(at, 9.8)], 9.75 + PRESS_MEMORY) == calm, "{e:?} never ends");
            let busy: Vec<Press> = (0..160).map(|n| (n % KEYS.len(), 10.0 - (160 - n) as f32 * 0.05)).collect();
            assert!(sum(&f(e, &busy, 10.0)) > 0);
        }
    }
    #[test]
    fn overlay_leaves_the_picture_alone_until_a_key_is_pressed() {
        let l = crate::config::Lighting { overlay: Some(Effect::Shockwave), ..Default::default() };
        assert_eq!(render(&l, 1.0, &[], 1.0), from_keys(&l.keys));
        assert!(render(&l, 1.0, &[(30, 0.95)], 1.0) != from_keys(&l.keys));
        assert_eq!(loop_frames(&l).len(), 40 * KEYS.len() * 3);
    }
    #[test]
    fn crt_ends_black_and_glow_ends_full() {
        let f = from_keys(&preset("signature"));
        assert_eq!(crt_off(1.0, &f), black());
        assert_eq!(glow_on(1.0, &f), f);
    }
}
