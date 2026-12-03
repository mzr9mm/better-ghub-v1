//! Executes actions. Presses and releases are paired per source, so a held control always
//! releases exactly what it pressed, even when the profile changes in between.
use crate::config::{Action, Repeat, Step};
use crate::layout;
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use windows::core::PCWSTR;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

/// Tags our own injected input so the keyboard hook ignores it.
pub const TAG: usize = 0x4247_4832;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Out { Scan(u16), Vk(u16) }

/// Output-only keys that do not exist on the board, as (id, label, virtual key).
pub const EXTRA: &[(&str, &str, u16)] = &[
    ("pause", "Pause", 0x13), ("play", "Play / pause", 0xB3), ("next", "Next track", 0xB0), ("prev", "Previous track", 0xB1), ("mute", "Mute", 0xAD),
    ("stop", "Stop", 0xB2), ("volup", "Volume up", 0xAF), ("voldown", "Volume down", 0xAE),
    ("browserback", "Browser back", 0xA6), ("browserfwd", "Browser forward", 0xA7), ("browserhome", "Browser home", 0xAC), ("calc", "Calculator", 0xB7),
    ("f13", "F13", 0x7C), ("f14", "F14", 0x7D), ("f15", "F15", 0x7E), ("f16", "F16", 0x7F), ("f17", "F17", 0x80), ("f18", "F18", 0x81),
    ("f19", "F19", 0x82), ("f20", "F20", 0x83), ("f21", "F21", 0x84), ("f22", "F22", 0x85), ("f23", "F23", 0x86), ("f24", "F24", 0x87),
];

pub fn resolve(id: &str) -> Option<Out> {
    if let Some(e) = EXTRA.iter().find(|e| e.0 == id) {
        return Some(Out::Vk(e.2));
    }
    layout::by_id(id).filter(|k| k.scan != 0).map(|k| Out::Scan(k.scan))
}

fn key_input(out: Out, up: bool) -> INPUT {
    let (vk, scan, mut flags) = match out {
        Out::Vk(v) => (v, 0, KEYBD_EVENT_FLAGS(0)),
        Out::Scan(s) => (0, s & 0xFF, KEYEVENTF_SCANCODE | if s > 0xFF { KEYEVENTF_EXTENDEDKEY } else { KEYBD_EVENT_FLAGS(0) }),
    };
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: TAG } } }
}
fn mouse_input(flags: MOUSE_EVENT_FLAGS, data: i32) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: TAG } } }
}
fn send(list: &[INPUT]) {
    if !list.is_empty() {
        unsafe {
            SendInput(list, std::mem::size_of::<INPUT>() as i32);
        }
    }
}

pub fn key(id: &str, up: bool) {
    if let Some(o) = resolve(id) {
        send(&[key_input(o, up)]);
    }
}
pub fn type_text(text: &str) {
    for u in text.encode_utf16() {
        let one = |up| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: u, dwFlags: KEYEVENTF_UNICODE | if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: TAG } },
        };
        send(&[one(false), one(true)]);
    }
}
pub fn hwheel(d: i32) {
    send(&[mouse_input(MOUSEEVENTF_HWHEEL, d)]);
}
/// Vertical wheel with a modifier, without disturbing a modifier the user is physically holding.
pub fn wheel_with(modifier: &str, d: i32) {
    let Some(o) = resolve(modifier) else { return };
    let vk = match modifier { "lshift" => VK_SHIFT, _ => VK_CONTROL };
    let held = unsafe { GetAsyncKeyState(vk.0 as i32) } < 0;
    let w = mouse_input(MOUSEEVENTF_WHEEL, d);
    if held { send(&[w]) } else { send(&[key_input(o, false), w, key_input(o, true)]) }
}
fn mouse_button(b: &str, up: bool) {
    let (f, data) = match (b, up) {
        ("left", false) => (MOUSEEVENTF_LEFTDOWN, 0),
        ("left", true) => (MOUSEEVENTF_LEFTUP, 0),
        ("right", false) => (MOUSEEVENTF_RIGHTDOWN, 0),
        ("right", true) => (MOUSEEVENTF_RIGHTUP, 0),
        ("middle", false) => (MOUSEEVENTF_MIDDLEDOWN, 0),
        ("middle", true) => (MOUSEEVENTF_MIDDLEUP, 0),
        ("back", false) => (MOUSEEVENTF_XDOWN, 1),
        ("back", true) => (MOUSEEVENTF_XUP, 1),
        ("forward", false) => (MOUSEEVENTF_XDOWN, 2),
        ("forward", true) => (MOUSEEVENTF_XUP, 2),
        _ => return,
    };
    send(&[mouse_input(f, data)]);
}

fn launch(target: &str, args: &str) -> Result<(), String> {
    if target.trim().is_empty() || target.chars().any(char::is_control) {
        return Err("Nothing to open".into());
    }
    let w = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (t, a, verb) = (w(target.trim()), w(args), w("open"));
    let r = unsafe { ShellExecuteW(None, PCWSTR(verb.as_ptr()), PCWSTR(t.as_ptr()), PCWSTR(a.as_ptr()), PCWSTR::null(), SW_SHOWNORMAL) };
    if r.0 as isize > 32 { Ok(()) } else { Err(format!("Windows could not open {target}")) }
}

enum Held { Keys(Vec<String>), Mouse(String), Loop(Arc<AtomicBool>), Shift, Nothing }

/// Things only the engine can do.
#[derive(Debug, Clone, PartialEq)]
pub enum Effectful { Profile(String), Bank(u8), DpiCycle(Vec<u16>), DpiShift(u16), DpiRestore, WheelMode, LightsToggle, GameMode, Error(String), Notice(String) }

#[derive(Default)]
pub struct Runner {
    held: Mutex<HashMap<String, Held>>,
    toggles: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

fn play(steps: &[Step], go: &dyn Fn() -> bool) {
    let mut down: Vec<&str> = Vec::new();
    for s in steps {
        if !go() { break; }
        match s {
            Step::Down { key: k } => { key(k, false); if !down.contains(&k.as_str()) { down.push(k); } std::thread::sleep(Duration::from_millis(4)); }
            Step::Up { key: k } => { key(k, true); down.retain(|d| *d != k); std::thread::sleep(Duration::from_millis(4)); }
            Step::Delay { ms } => {
                let mut left = (*ms).min(60_000) as u64;
                while left > 0 && go() { let n = left.min(20); std::thread::sleep(Duration::from_millis(n)); left -= n; }
            }
            Step::Text { text } => type_text(text),
        }
    }
    for k in down.iter().rev() { key(k, true); }
}

impl Runner {
    pub fn press(&self, src: &str, a: &Action) -> Option<Effectful> {
        // Auto-repeat of a remapped key: repeat only the last key of the combination.
        if let Some(h) = self.held.lock().unwrap().get(src) {
            if let Held::Keys(k) = h { if let Some(last) = k.last() { key(last, false); } }
            return None;
        }
        let mut eff = None;
        let held = match a {
            Action::Default | Action::Disabled | Action::Gesture { .. } => Held::Nothing,
            Action::Keys { keys } => {
                for k in keys { key(k, false); }
                Held::Keys(keys.clone())
            }
            Action::Mouse { button } => { mouse_button(button, false); Held::Mouse(button.clone()) }
            Action::Text { text } => { let t = text.clone(); std::thread::spawn(move || type_text(&t)); Held::Nothing }
            Action::Macro { steps, repeat } => {
                let steps = steps.clone();
                match repeat {
                    Repeat::Once => { std::thread::spawn(move || play(&steps, &|| true)); Held::Nothing }
                    Repeat::Hold => { let f = self.run_loop(steps); Held::Loop(f) }
                    Repeat::Toggle => {
                        let mut t = self.toggles.lock().unwrap();
                        match t.remove(src) { Some(f) => f.store(false, Ordering::SeqCst), None => { t.insert(src.into(), self.run_loop(steps)); } }
                        Held::Nothing
                    }
                }
            }
            Action::Launch { target, args } => { eff = launch(target, args).err().map(Effectful::Error); Held::Nothing }
            Action::Command { command } => {
                let r = std::process::Command::new("powershell.exe").args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", command]).creation_flags(0x0800_0000).spawn();
                eff = r.err().map(|e| Effectful::Error(format!("Command failed to start: {e}")));
                Held::Nothing
            }
            Action::Profile { id } => { eff = Some(Effectful::Profile(id.clone())); Held::Nothing }
            Action::Bank { bank } => { eff = Some(Effectful::Bank((*bank).min(2))); Held::Nothing }
            Action::DpiCycle { steps } => { eff = Some(Effectful::DpiCycle(steps.clone())); Held::Nothing }
            Action::DpiShift { dpi } => { eff = Some(Effectful::DpiShift(*dpi)); Held::Shift }
            Action::WheelMode => { eff = Some(Effectful::WheelMode); Held::Nothing }
            Action::LightsToggle => { eff = Some(Effectful::LightsToggle); Held::Nothing }
            Action::GameMode => { eff = Some(Effectful::GameMode); Held::Nothing }
            Action::MicMute => { eff = Some(match crate::system::toggle_mic() { Ok(true) => Effectful::Notice("Microphone muted".into()), Ok(false) => Effectful::Notice("Microphone on".into()), Err(e) => Effectful::Error(e) }); Held::Nothing }
        };
        self.held.lock().unwrap().insert(src.into(), held);
        eff
    }

    fn run_loop(&self, steps: Vec<Step>) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(true));
        let f = flag.clone();
        std::thread::spawn(move || while f.load(Ordering::SeqCst) {
            play(&steps, &|| f.load(Ordering::SeqCst));
            std::thread::sleep(Duration::from_millis(10));
        });
        flag
    }

    pub fn release(&self, src: &str) -> Option<Effectful> {
        match self.held.lock().unwrap().remove(src)? {
            Held::Keys(k) => { for k in k.iter().rev() { key(k, true); } None }
            Held::Mouse(b) => { mouse_button(&b, true); None }
            Held::Loop(f) => { f.store(false, Ordering::SeqCst); None }
            Held::Shift => Some(Effectful::DpiRestore),
            Held::Nothing => None,
        }
    }

    pub fn tap(&self, src: &str, a: &Action) -> Option<Effectful> {
        let e = self.press(src, a);
        if !matches!(a, Action::DpiShift { .. }) {
            std::thread::sleep(Duration::from_millis(12));
        }
        self.release(src).or(e)
    }

    /// Releases everything whose source starts with `prefix` (device unplugged, shutdown).
    pub fn release_all(&self, prefix: &str) {
        let v: Vec<String> = self.held.lock().unwrap().keys().filter(|k| k.starts_with(prefix)).cloned().collect();
        for s in v { self.release(&s); }
        if prefix.is_empty() {
            for (_, f) in self.toggles.lock().unwrap().drain() { f.store(false, Ordering::SeqCst); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_board_key_can_be_sent() {
        for k in layout::KEYS {
            let special = k.group == layout::Group::G || matches!(k.id, "logo" | "bright");
            assert_eq!(resolve(k.id).is_some(), !special, "{}", k.id);
        }
    }
    #[test]
    fn engine_actions_are_reported_and_shift_restores() {
        let r = Runner::default();
        assert_eq!(r.press("m", &Action::DpiShift { dpi: 400 }), Some(Effectful::DpiShift(400)));
        assert_eq!(r.press("m", &Action::DpiShift { dpi: 400 }), None);
        assert_eq!(r.release("m"), Some(Effectful::DpiRestore));
        assert_eq!(r.release("m"), None);
    }
}
