//! Low-level keyboard hook: remaps, reactive lighting, macro recording.
//! Reactive lighting and macro recording listen through Raw Input: Windows does not call a process's
//! own hook while one of its windows is focused if it also uses Raw Input (measured 2026-11-30). The callback only does table lookups and channel sends; actions run on the engine's thread.
use crate::actions::TAG;
use crate::config::{Action, Step};
use crate::layout::{self, KEYS};
use crate::lighting::Press;
use crossbeam_channel::Sender;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::Instant;
use windows::core::w;
use windows::Win32::Foundation::*;
use windows::Win32::UI::Input::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub struct KeyEvent { pub key: usize, pub down: bool, pub action: Action }

#[derive(Default)]
struct Record { steps: Vec<Step>, last: Option<Instant>, down: Vec<usize> }

pub struct Hook {
    table: RwLock<Vec<Option<Action>>>,
    /// Keys we swallowed on press, so their release is swallowed too even if the table changed.
    swallowed: Mutex<Vec<bool>>,
    presses: Mutex<Vec<Press>>,
    recording: AtomicBool,
    record: Mutex<Record>,
    tx: Sender<KeyEvent>,
    epoch: Instant,
    seen: AtomicU64,
    calls: AtomicU64,
    injected: AtomicU64,
    unmapped: AtomicU64,
    raw: AtomicU64,
    /// Empty when the hook is installed, otherwise why it is not.
    failure: Mutex<String>,
}

static HOOK: OnceLock<Arc<Hook>> = OnceLock::new();

pub fn normalize_scan(scan: u32, extended: bool) -> u16 {
    match (scan as u16, extended) {
        (0x36, true) => 0x36,   // right Shift carries a stray extended flag
        (0x45, true) => 0x45,   // Num Lock does too
        (0x45, false) => 0,     // Pause shares its code
        (s, true) if s <= 0xFF => 0xE000 | s,
        (s, _) if s <= 0xFF => s,
        _ => 0,                 // AltGr's synthetic Ctrl (0x21D)
    }
}

unsafe extern "system" fn proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        if let Some(h) = HOOK.get() { h.calls.fetch_add(1, Ordering::Relaxed); }
        let kb = &*(l.0 as *const KBDLLHOOKSTRUCT);
        if kb.dwExtraInfo != TAG && kb.flags.0 & LLKHF_INJECTED.0 == 0 {
            let idx = layout::index_of_scan(normalize_scan(kb.scanCode, kb.flags.0 & LLKHF_EXTENDED.0 != 0));
            if let (Some(h), None) = (HOOK.get(), idx) { h.unmapped.fetch_add(1, Ordering::Relaxed); }
            if let (Some(h), Some(i)) = (HOOK.get(), idx) {
                let down = matches!(w.0 as u32, WM_KEYDOWN | WM_SYSKEYDOWN);
                if h.on_key(i, down) {
                    return LRESULT(1);
                }
            }
        } else if let Some(h) = HOOK.get() {
            h.injected.fetch_add(1, Ordering::Relaxed);
        }
    }
    CallNextHookEx(HHOOK::default(), code, w, l)
}

impl Hook {
    fn on_key(&self, i: usize, down: bool) -> bool {
        if self.recording.load(Ordering::Relaxed) { return false; }
        if down {
            self.seen.fetch_add(1, Ordering::Relaxed);
        }
        let mut sw = self.swallowed.lock().unwrap();
        if down {
            let act = self.table.read().unwrap()[i].clone();
            if let Some(action) = act {
                if !sw[i] { self.press_visual(i); }
                sw[i] = true;
                let _ = self.tx.send(KeyEvent { key: i, down: true, action });
                return true;
            }
            false
        } else if std::mem::take(&mut sw[i]) {
            let _ = self.tx.send(KeyEvent { key: i, down: false, action: Action::Default });
            true
        } else {
            false
        }
    }

    /// Physical key presses the hook received so far.
    pub fn status(&self) -> String { format!("hook {}, {} events ({} injected, {} unmapped), {} presses; raw input {} events", match self.failure.lock().unwrap().as_str() { "" => "installed".to_string(), m => format!("NOT installed: {m}") }, self.calls.load(Ordering::Relaxed), self.injected.load(Ordering::Relaxed), self.unmapped.load(Ordering::Relaxed), self.seen(), self.raw.load(Ordering::Relaxed)) }
    pub fn seen(&self) -> u64 { self.seen.load(Ordering::Relaxed) }
    pub fn now(&self) -> f32 { self.epoch.elapsed().as_secs_f32() }
    pub fn presses(&self) -> Vec<Press> { self.presses.lock().unwrap().clone() }
    pub fn press_visual(&self, i: usize) {
        let now = self.now();
        let mut p = self.presses.lock().unwrap();
        p.retain(|x| now - x.1 < crate::lighting::PRESS_MEMORY);
        if p.len() >= 160 { p.remove(0); }
        p.push((i, now));
    }

    fn record(&self, i: usize, down: bool) {
        if !self.recording.load(Ordering::Relaxed) { return; }
        let mut r = self.record.lock().unwrap();
        if down == r.down.contains(&i) { return; }
        // A release whose press came before recording started means nothing.
        if let Some(t) = r.last {
            let ms = t.elapsed().as_millis().min(2000) as u32;
            if ms >= 5 { r.steps.push(Step::Delay { ms }); }
        }
        r.last = Some(Instant::now());
        let key = KEYS[i].id.to_string();
        if down { r.down.push(i); r.steps.push(Step::Down { key }); } else { r.down.retain(|d| *d != i); r.steps.push(Step::Up { key }); }
    }

    /// WM_INPUT: a physical key moved. Auto-repeat does not start new ripples.
    unsafe fn on_raw(&self, l: LPARAM, held: &mut [bool]) {
        let mut r = RAWINPUT::default();
        let mut n = std::mem::size_of::<RAWINPUT>() as u32;
        let head = std::mem::size_of::<RAWINPUTHEADER>() as u32;
        if GetRawInputData(HRAWINPUT(l.0 as *mut _), RID_INPUT, Some(&mut r as *mut _ as *mut _), &mut n, head) == u32::MAX || r.header.dwType != RIM_TYPEKEYBOARD.0 { return; }
        let k = r.data.keyboard;
        self.raw.fetch_add(1, Ordering::Relaxed);
        if k.Flags & 4 != 0 { return; } // E1 prefix: Pause
        let scan = if k.Flags & 2 != 0 { 0xE000 | k.MakeCode } else { k.MakeCode };
        let Some(i) = layout::index_of_scan(scan) else { return };
        let down = k.Flags & 1 == 0;
        // No device handle means the input was synthesised by a program.
        if r.header.hDevice.0.is_null() { return; }
        if down && !held[i] { self.press_visual(i); }
        held[i] = down;
        self.record(i, down);
    }

    pub fn set_remaps<'a>(&self, m: impl Iterator<Item = (&'a String, &'a Action)>) {
        let mut t = vec![None; KEYS.len()];
        for (id, a) in m {
            if *a == Action::Default { continue; }
            if let Some(i) = KEYS.iter().position(|k| k.id == id) { t[i] = Some(a.clone()); }
        }
        *self.table.write().unwrap() = t;
    }

    pub fn record_start(&self) {
        *self.record.lock().unwrap() = Record::default();
        self.recording.store(true, Ordering::SeqCst);
    }
    /// Returns a balanced sequence: releases without a press are dropped, missing releases added.
    pub fn record_stop(&self) -> Vec<Step> {
        self.recording.store(false, Ordering::SeqCst);
        let mut r = std::mem::take(&mut *self.record.lock().unwrap());
        while matches!(r.steps.last(), Some(Step::Delay { .. })) { r.steps.pop(); }
        for i in r.down { r.steps.push(Step::Up { key: KEYS[i].id.into() }); }
        r.steps
    }
    pub fn recording(&self) -> bool { self.recording.load(Ordering::SeqCst) }
}

pub fn start(tx: Sender<KeyEvent>) -> Arc<Hook> {
    let h = Arc::new(Hook {
        table: RwLock::new(vec![None; KEYS.len()]),
        swallowed: Mutex::new(vec![false; KEYS.len()]),
        presses: Mutex::new(vec![]),
        recording: AtomicBool::new(false),
        record: Mutex::new(Record::default()),
        tx,
        epoch: Instant::now(),
        seen: AtomicU64::new(0),
        calls: AtomicU64::new(0),
        injected: AtomicU64::new(0),
        unmapped: AtomicU64::new(0),
        raw: AtomicU64::new(0),
        failure: Mutex::new("starting".into()),
    });
    let _ = HOOK.set(h.clone());
    std::thread::spawn(|| unsafe {
        let say = |m: String| { if let Some(h) = HOOK.get() { *h.failure.lock().unwrap() = m; } };
        let hook = match SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), None, 0) {
            Ok(h) => { say(String::new()); h }
            Err(e) => return say(e.to_string()),
        };
        // A message-only window is enough: WM_INPUT is posted, so the loop below sees it.
        if let Ok(win) = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), w!(""), WINDOW_STYLE(0), 0, 0, 0, 0, HWND_MESSAGE, None, None, None) {
            let dev = RAWINPUTDEVICE { usUsagePage: 1, usUsage: 6, dwFlags: RIDEV_INPUTSINK, hwndTarget: win };
            if let Err(e) = RegisterRawInputDevices(&[dev], std::mem::size_of::<RAWINPUTDEVICE>() as u32) { say(format!("raw input: {e}")); }
        }
        let mut held = vec![false; KEYS.len()];
        let mut m = MSG::default();
        while GetMessageW(&mut m, HWND::default(), 0, 0).as_bool() {
            if m.message == WM_INPUT {
                if let Some(h) = HOOK.get() { h.on_raw(m.lParam, &mut held); }
            }
            DispatchMessageW(&m);
        }
        let _ = UnhookWindowsHookEx(hook);
    });
    h
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scan_quirks() {
        assert_eq!(normalize_scan(0x36, true), 0x36);
        assert_eq!(normalize_scan(0x21D, false), 0);
        assert_eq!(normalize_scan(0x1C, true), 0xE01C);
        assert_eq!(normalize_scan(0x45, true), 0x45);
    }
    fn bare(tx: Sender<KeyEvent>) -> Hook {
        Hook { table: RwLock::new(vec![None; KEYS.len()]), swallowed: Mutex::new(vec![false; KEYS.len()]), presses: Mutex::new(vec![]), recording: AtomicBool::new(false), record: Mutex::new(Record::default()), tx, epoch: Instant::now(), seen: AtomicU64::new(0), calls: AtomicU64::new(0), injected: AtomicU64::new(0), unmapped: AtomicU64::new(0), raw: AtomicU64::new(0), failure: Mutex::new(String::new()) }
    }
    #[test]
    fn recording_is_balanced() {
        let h = bare(crossbeam_channel::unbounded().0);
        h.record_start();
        h.record(5, false);
        h.record(5, true);
        h.record(5, true);
        h.record(6, true);
        h.record(6, false);
        let v: Vec<_> = h.record_stop().into_iter().filter(|s| !matches!(s, Step::Delay { .. })).collect();
        assert_eq!(v, vec![Step::Down { key: KEYS[5].id.into() }, Step::Down { key: KEYS[6].id.into() }, Step::Up { key: KEYS[6].id.into() }, Step::Up { key: KEYS[5].id.into() }]);
    }
    #[test]
    fn release_stays_swallowed_after_profile_change() {
        let (tx, rx) = crossbeam_channel::unbounded();
        let h = bare(tx);
        let i = KEYS.iter().position(|k| k.id == "caps").unwrap();
        let (id, a) = ("caps".to_string(), Action::Disabled);
        h.set_remaps(std::iter::once((&id, &a)));
        assert!(h.on_key(i, true));
        h.set_remaps(std::iter::empty());
        assert!(h.on_key(i, false));
        assert!(!h.on_key(i, true));
        assert_eq!(rx.len(), 2);
    }
}
