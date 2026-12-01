//! EVE Online: lights driven by the game log files the client writes itself.
//!
//! Read-only. Nothing is sent to the game, its memory, its window or CCP's servers, and the EVE
//! profile carries no macros, remaps or gestures. Chat logs are never opened.
use crate::layout::{Group, KEYS};
use crate::lighting::{mix, scale, screen, Frame, Rgb};
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind { Hit, Dealt, Repair, Drain, Tackled, Bounty, Mining, Jump, Undock, Warning }
#[derive(Debug, Clone, Copy)]
pub struct Event { pub kind: Kind, pub amount: f32, pub at: f32 }

fn strip(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut tag = false;
    for c in s.chars() {
        match c { '<' => tag = true, '>' => tag = false, c if !tag => out.push(c), _ => {} }
    }
    out
}

/// One log line. Only the words the client writes are looked at, never names.
pub fn parse(line: &str) -> Option<(Kind, f32)> {
    let rest = line.trim_start().strip_prefix('[')?.split_once("] (")?.1;
    let (class, raw) = rest.split_once(") ")?;
    let text = strip(raw);
    let text = text.trim();
    let digits: String = text.trim_start_matches(['-', '+']).chars().take_while(|c| c.is_ascii_digit() || matches!(c, ',' | '.')).filter(|c| c.is_ascii_digit()).collect();
    let amount = digits.parse::<f32>().unwrap_or(0.0);
    let is = |k| Some((k, amount));
    match class {
        "combat" => {
            if text.contains(" repaired ") || text.contains("shield boosted") { return is(Kind::Repair); }
            // The client colours what was done to you and what you did differently.
            if text.contains("energy neutralized") || text.contains("energy drained") { return if raw.contains("ffe57f7f") { is(Kind::Drain) } else { None }; }
            if text.starts_with("Warp scramble attempt") || text.starts_with("Warp disruption attempt") {
                return if text.trim_end_matches(['!', '.']).ends_with("to you") { is(Kind::Tackled) } else { None };
            }
            if amount == 0.0 { return None; }
            let word = raw.split_once("<font size=10>")?.1;
            if word.starts_with("from<") { is(Kind::Hit) } else if word.starts_with("to<") { is(Kind::Dealt) } else { None }
        }
        "bounty" => is(Kind::Bounty),
        "mining" => is(Kind::Mining),
        "None" if text.starts_with("Jumping from ") => is(Kind::Jump),
        "None" if text.starts_with("Undocking from ") => is(Kind::Undock),
        "notify" if text.contains("run out of charges") || text.starts_with("Your cloak deactivates") || text.contains("capacitor has only") || text.contains("capacitor is empty") => is(Kind::Warning),
        _ => None,
    }
}

/// Follows the newest log files; several clients may be writing at once.
#[derive(Default)]
pub struct Tail { files: HashMap<PathBuf, (u64, Vec<u8>)>, started: bool }
impl Tail {
    pub fn poll(&mut self, dir: &Path) -> Vec<(Kind, f32)> {
        let mut names: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "txt")).collect();
        names.sort();
        let mut out = vec![];
        for p in names.into_iter().rev().take(6) {
            let Ok(mut f) = std::fs::File::open(&p) else { continue };
            let Ok(len) = f.seek(SeekFrom::End(0)) else { continue };
            // What was written before the profile came up is history; a file born later is read whole.
            let first = !self.started;
            let (at, part) = self.files.entry(p).or_insert_with(|| (if first { len } else { 0 }, vec![]));
            if len < *at { *at = 0; part.clear(); }
            if len == *at { continue; }
            let mut buf = vec![];
            if f.seek(SeekFrom::Start(*at)).is_err() || f.take(256 * 1024).read_to_end(&mut buf).is_err() { continue; }
            *at += buf.len() as u64;
            part.extend_from_slice(&buf);
            let Some(end) = part.iter().rposition(|b| *b == b'\n') else { continue };
            let done: Vec<u8> = part.drain(..=end).collect();
            out.extend(String::from_utf8_lossy(&done).lines().filter_map(parse));
        }
        self.started = true;
        out
    }
}

fn pulse(age: f32, life: f32) -> f32 { if (0.0..life).contains(&age) { 1.0 - age / life } else { 0.0 } }
/// Events are kept this long, for the damage scale.
pub const LIFE: f32 = 60.0;

/// Lays the events over the picture. Everything fades smoothly, so a long fight never strobes.
/// `modules` is the colour that marks F1-F8; other profiles pass none, so their own colours stay.
pub fn paint(base: Frame, events: &[Event], now: f32, modules: Option<Rgb>) -> Frame {
    if modules.is_none() && events.is_empty() { return base; }
    let of = |k: Kind| events.iter().filter(move |e| e.kind == k);
    let newest = |k: Kind| of(k).map(|e| now - e.at).fold(f32::MAX, f32::min);
    let taken = of(Kind::Hit).filter(|e| now - e.at < 4.0).map(|e| e.amount * (1.0 - (now - e.at) / 4.0)).sum::<f32>();
    // Scaled to the worst hit of the last minute, so it suits a frigate as well as a capital.
    let worst = of(Kind::Hit).map(|e| e.amount).fold(60.0f32, f32::max);
    let heat = (taken / (worst * 4.0)).min(1.0);
    let under_fire = heat * 0.55;
    let deal = pulse(newest(Kind::Dealt), 0.7);
    let (repair, drain) = (pulse(newest(Kind::Repair), 1.4), pulse(newest(Kind::Drain), 2.0));
    let tackle = pulse(newest(Kind::Tackled), 5.0).sqrt() * ((now * 5.0).sin() * 0.35 + 0.65);
    let warn = pulse(newest(Kind::Warning), 2.0);
    let (bounty, jump, undock, mining) = (newest(Kind::Bounty), newest(Kind::Jump), newest(Kind::Undock), pulse(newest(Kind::Mining), 1.8));
    base.into_iter()
        .zip(KEYS)
        .map(|(c, k)| {
            let (x, y) = (k.x + k.w / 2.0, k.y + k.h / 2.0);
            let mut c = c;
            let fnum: u32 = k.id.strip_prefix('f').and_then(|n| n.parse().ok()).unwrap_or(0);
            if let Some(a) = modules.filter(|_| (1..=8).contains(&fnum)) { c = screen(c, scale(a, 0.75)); }
            if warn > 0.0 && (9..=12).contains(&fnum) { c = mix(c, [255, 150, 0], warn); }
            // Red closes in from the sides while you are being hit.
            if under_fire > 0.02 { c = mix(c, [255, 0, 10], under_fire * (((x - 12.0).abs() / 12.0).powi(2) * 0.8 + 0.2)); }
            if k.group == Group::Num {
                let n = match k.id { "0" => 10.0, d => d.parse::<f32>().unwrap_or(99.0) };
                let lit = (heat * 10.0 - n + 1.0).clamp(0.0, 1.0);
                if n < 11.0 && lit > 0.0 { c = mix(c, mix([60, 255, 60], [255, 20, 0], n / 10.0), lit); }
            }
            if k.group == Group::Pad { c = mix(c, [0, 230, 255], deal * 0.8); }
            if matches!(k.group, Group::Nav | Group::Arrow) { c = mix(c, [40, 255, 90], repair * 0.85); }
            if matches!(k.id, "lctrl" | "lwin" | "lalt" | "space" | "ralt" | "rwin" | "menu" | "rctrl") { c = mix(mix(c, [20, 60, 255], drain), [0, 255, 190], mining * 0.8); }
            if matches!(k.group, Group::G | Group::Logo) || k.id == "esc" { c = mix(c, [210, 0, 255], tackle); }
            if bounty < 1.4 { c = mix(c, [255, 190, 20], (1.0 - (x - bounty / 1.4 * 28.0 + 2.0).abs() / 3.0).clamp(0.0, 1.0)); }
            if jump < 1.8 { let r = ((x - 12.0).powi(2) + ((y - 4.0) * 2.0).powi(2)).sqrt(); c = mix(c, [200, 225, 255], (1.0 - (r - jump * 8.5).abs() / 2.6).clamp(0.0, 1.0) * (1.0 - jump / 1.8)); }
            if undock < 1.4 { c = mix(c, [255, 170, 60], (1.0 - (y - (7.5 - undock / 1.4 * 9.0)).abs() / 1.3).clamp(0.0, 1.0)); }
            c
        })
        .map(|c: Rgb| std::array::from_fn(|i| c[i].saturating_add(2) & 0xFC))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    const HIT: &str = "[ 2026.01.02 03:04:05 ] (combat) <color=0xffcc0000><b>93</b> <color=0x77ffffff><font size=10>from</font> <b><color=0xffffffff>Some to Pirate</b><font size=10><color=0x77ffffff> - Light Missile - Hits";
    #[test]
    fn lines() {
        assert_eq!(parse(HIT), Some((Kind::Hit, 93.0)));
        assert_eq!(parse(&HIT.replace(">from<", ">to<")), Some((Kind::Dealt, 93.0)));
        let l = |s: &str| parse(&format!("[ 2026.01.02 03:04:05 ] {s}"));
        assert_eq!(l("(combat) Some Pirate misses you completely"), None);
        assert_eq!(l("(combat) <color=0xffccff66><b>310</b><color=0x77ffffff><font size=10> remote armor repaired by <b>X</b>"), Some((Kind::Repair, 310.0)));
        assert_eq!(l("(combat) <color=0xffe57f7f><b>40 GJ</b><font size=10> energy neutralized </font>"), Some((Kind::Drain, 40.0)));
        assert_eq!(l("(combat) <color=0xff7fffff><b>40 GJ</b><font size=10> energy neutralized </font>"), None);
        assert_eq!(l("(combat) <b>Warp scramble attempt</b> <font>from</font> <b>A</b> <font>to <b>you!"), Some((Kind::Tackled, 0.0)));
        assert_eq!(l("(combat) <b>Warp scramble attempt</b> <font>from</font> <b>you</b> <font>to <b>Youth!"), None);
        assert_eq!(l("(None) Jumping from A to B"), Some((Kind::Jump, 0.0)));
        assert_eq!(l("(bounty) <b>12,500 ISK</b> added to next bounty payout"), Some((Kind::Bounty, 12500.0)));
        assert_eq!(l("(notify) Ship stopping"), None);
        assert_eq!(parse("  Gamelog"), None);
    }
    #[test]
    fn tail_skips_history_and_joins_split_lines() {
        use std::io::Write;
        let d = std::env::temp_dir().join(format!("bghub-eve-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let mut f = std::fs::File::create(d.join("20260101_000000_1.txt")).unwrap();
        writeln!(f, "{HIT}").unwrap();
        let mut t = Tail::default();
        assert!(t.poll(&d).is_empty(), "old lines are not replayed");
        f.write_all(&HIT.as_bytes()[..40]).unwrap();
        assert!(t.poll(&d).is_empty());
        f.write_all(&HIT.as_bytes()[40..]).unwrap();
        f.write_all(b"\r\n").unwrap();
        assert_eq!(t.poll(&d), vec![(Kind::Hit, 93.0)]);
        std::fs::write(d.join("20260101_000001_1.txt"), format!("{HIT}\r\n")).unwrap();
        assert_eq!(t.poll(&d).len(), 1, "a new client's log is read from its start");
        drop(f);
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn outside_the_eve_profile_only_events_change_the_colours() {
        let red = vec![[255, 0, 0]; KEYS.len()];
        assert_eq!(paint(red.clone(), &[], 100.0, None), red);
        let e = [Event { kind: Kind::Dealt, amount: 500.0, at: 100.0 }];
        let f = paint(red.clone(), &e, 100.2, None);
        assert!(f.iter().zip(KEYS).any(|(c, k)| k.group == Group::Pad && c[2] > 0), "events still show");
        assert!(f.iter().zip(KEYS).all(|(c, k)| k.group != Group::Fn || c[1] + c[2] == 0), "F keys keep the preset");
    }
    #[test]
    fn quiet_space_only_marks_the_modules_and_events_fade() {
        let b = crate::lighting::black();
        let calm = paint(b.clone(), &[], 100.0, Some([0, 150, 255]));
        assert_eq!(calm.iter().filter(|c| c.iter().any(|v| *v > 0)).count(), 8);
        for k in [Kind::Hit, Kind::Dealt, Kind::Repair, Kind::Drain, Kind::Tackled, Kind::Bounty, Kind::Mining, Kind::Jump, Kind::Undock, Kind::Warning] {
            let e = [Event { kind: k, amount: 500.0, at: 100.0 }];
            assert!(paint(b.clone(), &e, 100.4, Some([0, 150, 255])) != calm, "{k:?} shows nothing");
            assert_eq!(paint(b.clone(), &e, 106.0, Some([0, 150, 255])), calm, "{k:?} does not end");
        }
    }
}
