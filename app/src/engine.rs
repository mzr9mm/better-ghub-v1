//! Ties devices, profiles, input and lighting together.
//!
//! Threads: `manager` connects and configures devices, `input` turns events into actions,
//! `lights` renders, `monitor` follows the foreground app. Input never waits on lighting or on
//! device configuration, which is what keeps the thumb wheel from stalling.
use crate::actions::{self, Effectful, Runner};
use crate::config::{self, Action, Config, LightMode, Lighting, MouseCfg, Step, ThumbMode};
use crate::eve;
use crate::g915::{self, Battery, G915};
use crate::hid;
use crate::hidpp::{Channel, PpError, PpEvent};
use crate::hooks::{self, Hook, KeyEvent};
use crate::layout::{self, KEYS};
use crate::lighting::{self, Frame};
use crate::mx3::{self, Mx3};
use crate::system;
use crossbeam_channel::{select, unbounded, Receiver, Sender};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase { Awake, Dim, Off }

#[derive(Debug, Clone, Serialize, Default)]
pub struct DeviceState {
    pub connected: bool,
    pub name: String,
    pub link: String,
    pub battery: Option<Battery>,
    pub firmware: Option<String>,
    /// Recognised and shown, but the app cannot set it up yet (devices still being tested).
    pub view_only: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct State {
    pub keyboard: DeviceState,
    pub mouse: DeviceState,
    pub profile: String,
    pub bank: u8,
    pub exe: String,
    pub phase: Phase,
    pub dpi: u16,
    pub ratchet: bool,
    pub lights_off: bool,
    pub hands_off: bool,
    pub recording: bool,
    pub ghub: bool,
    pub options: bool,
    pub fps: u32,
    /// Connected mouse's DPI range: lowest, highest, step.
    pub dpi_range: (u16, u16, u16),
    /// Finish read from the mouse ("midgrey" / "graphite"), when known.
    pub mouse_color: Option<String>,
    pub notice: String,
    pub notice_id: u64,
    /// Controls seen physically pressed, so the UI can show them live.
    pub pressed: Vec<String>,
}

enum In { Kb(PpEvent), Ms(PpEvent) }

/// Razer DeathStalker keyboards by USB product id (shown, not driven yet).
fn razer_keyboard(pid: u16) -> Option<&'static str> {
    Some(match pid {
        0x0204 => "Razer DeathStalker Chroma",
        0x0118 => "Razer DeathStalker Essential",
        0x0295 => "Razer DeathStalker V2",
        0x0290 | 0x0292 => "Razer DeathStalker V2 Pro",
        0x0296 | 0x0298 => "Razer DeathStalker V2 Pro TKL",
        _ => return None,
    })
}

#[derive(Default)]
struct Mr { armed: bool, target: Option<(String, u8, usize)> }

pub struct Engine {
    pub cfg: RwLock<Config>,
    kb: RwLock<Option<Arc<G915>>>,
    ms: RwLock<Option<Arc<Mx3>>>,
    st: Mutex<State>,
    pub version: AtomicU64,
    pub cfg_version: AtomicU64,
    manual: Mutex<Option<String>>,
    /// A game mode animation asked for: true = on, false = off.
    game_anim: Mutex<Option<bool>>,
    runner: Runner,
    hook: Arc<Hook>,
    frame: Mutex<Frame>,
    logs: Mutex<VecDeque<String>>,
    /// The same lines on disk, so they outlive the app. Started afresh each launch.
    file: Mutex<Option<std::fs::File>>,
    tx: Sender<In>,
    kb_init: AtomicBool,
    /// Set once the keyboard accepted software control; lighting waits for it.
    kb_ready: AtomicBool,
    kb_apply: AtomicBool,
    kb_bright: AtomicBool,
    /// Look at the keyboard's lighting state now instead of at the next round.
    check_lights: AtomicBool,
    ms_apply: AtomicBool,
    rescan: AtomicBool,
    quit: AtomicBool,
    preview: Mutex<Option<Instant>>,
    /// Gallery item being tried out, and when that began.
    trying: Mutex<Option<(Lighting, Instant)>>,
    /// What EVE's log said lately.
    eve: Mutex<Vec<eve::Event>>,
    mr: Mutex<Mr>,
    /// Last thumb wheel movement, for the activity log.
    turn: Mutex<(Instant, i16)>,
    /// Direction, last movement, steps seen against it.
    thumb_dir: Mutex<(i32, Instant, u32)>,
    /// Links already asked for a view-only mouse, with what answered.
    seen_ms: Mutex<Vec<(u16, Option<&'static str>)>>,
}

impl Engine {
    pub fn start(cfg: Config) -> Arc<Self> {
        let (tx, rx) = unbounded();
        let (ktx, krx) = unbounded();
        let first = cfg.lock.clone().filter(|l| cfg.profiles.iter().any(|p| p.id == *l)).unwrap_or_else(|| cfg.profiles[0].id.clone());
        let e = Arc::new(Self {
            st: Mutex::new(State {
                keyboard: Default::default(),
                mouse: Default::default(),
                profile: first.clone(),
                bank: 0,
                exe: String::new(),
                phase: Phase::Awake,
                dpi: cfg.profile(&first).mouse.dpi,
                ratchet: cfg.profile(&first).mouse.ratchet,
                lights_off: false,
                hands_off: false,
                recording: false,
                ghub: false,
                options: false,
                fps: 0,
                dpi_range: mx3::DPI_FALLBACK,
                mouse_color: None,
                notice: String::new(),
                notice_id: 0,
                pressed: vec![],
            }),
            cfg: RwLock::new(cfg),
            kb: RwLock::new(None),
            ms: RwLock::new(None),
            version: AtomicU64::new(1),
            cfg_version: AtomicU64::new(1),
            manual: Mutex::new(None),
            game_anim: Mutex::new(None),
            runner: Runner::default(),
            hook: hooks::start(ktx),
            frame: Mutex::new(lighting::black()),
            logs: Mutex::new(VecDeque::new()),
            file: Mutex::new(std::fs::create_dir_all(config::dir()).ok().and_then(|_| std::fs::File::create(config::dir().join("log.txt")).ok())),
            tx,
            kb_init: AtomicBool::new(false),
            kb_ready: AtomicBool::new(false),
            kb_apply: AtomicBool::new(false),
            kb_bright: AtomicBool::new(false),
            check_lights: AtomicBool::new(false),
            ms_apply: AtomicBool::new(false),
            rescan: AtomicBool::new(true),
            quit: AtomicBool::new(false),
            preview: Mutex::new(None),
            trying: Mutex::new(None),
            eve: Mutex::new(vec![]),
            mr: Mutex::new(Mr::default()),
            turn: Mutex::new((Instant::now(), 0)),
            thumb_dir: Mutex::new((0, Instant::now(), 0)),
            seen_ms: Mutex::new(vec![]),
        });
        e.refresh_remaps();
        let spawn = |name: &str, f: Box<dyn FnOnce() + Send>| { let _ = std::thread::Builder::new().name(name.into()).spawn(f); };
        let c = e.clone();
        spawn("manager", Box::new(move || c.manager()));
        let c = e.clone();
        spawn("input", Box::new(move || c.input(rx, krx)));
        let c = e.clone();
        spawn("lights", Box::new(move || c.lights()));
        let c = e.clone();
        spawn("monitor", Box::new(move || c.monitor()));
        let c = e.clone();
        spawn("eve", Box::new(move || c.eve_log()));
        e
    }

    // ---- state -----------------------------------------------------------------------------

    fn update(&self, f: impl FnOnce(&mut State)) {
        f(&mut self.st.lock().unwrap());
        self.version.fetch_add(1, SeqCst);
    }
    pub fn state(&self) -> State { self.st.lock().unwrap().clone() }
    pub fn frame(&self) -> Frame { self.frame.lock().unwrap().clone() }
    pub fn logs(&self) -> Vec<String> { self.logs.lock().unwrap().iter().cloned().collect() }
    pub fn log(&self, m: impl Into<String>) {
        let line = format!("{}  {}", chrono::Local::now().format("%H:%M:%S%.3f"), m.into());
        if let Some(f) = self.file.lock().unwrap().as_mut() {
            use std::io::Write;
            // Enough to diagnose a session without growing for ever.
            if f.metadata().map_or(true, |m| m.len() < 2_000_000) { let _ = writeln!(f, "{line}"); }
        }
        let mut l = self.logs.lock().unwrap();
        l.push_back(line);
        if l.len() > 400 { l.pop_front(); }
    }
    pub fn notice(&self, m: impl Into<String>) {
        let m = m.into();
        self.log(m.clone());
        self.update(|s| { s.notice = m; s.notice_id += 1; });
    }
    pub fn keyboard(&self) -> Option<Arc<G915>> { self.kb.read().unwrap().clone() }
    pub fn mouse(&self) -> Option<Arc<Mx3>> { self.ms.read().unwrap().clone() }
    fn mouse_cfg(&self) -> MouseCfg { let id = self.st.lock().unwrap().profile.clone(); self.cfg.read().unwrap().profile(&id).mouse.clone() }

    fn refresh_remaps(&self) {
        let (id, bank) = { let s = self.st.lock().unwrap(); (s.profile.clone(), s.bank) };
        let c = self.cfg.read().unwrap();
        self.hook.set_remaps(c.profile(&id).key_actions(bank as usize).iter());
    }

    pub fn set_config(&self, new: Config) -> Result<(), String> {
        let new = new.sanitize();
        let id = self.st.lock().unwrap().profile.clone();
        let (ms, kb, bright) = {
            let old = self.cfg.read().unwrap();
            let (o, n) = (old.profile(&id), new.profile(&id));
            (o.mouse != n.mouse, o.game_keys != n.game_keys || old.brightness != new.brightness, old.brightness != new.brightness)
        };
        let gone = !new.profiles.iter().any(|p| p.id == id);
        let fallback = new.profiles[0].id.clone();
        *self.cfg.write().unwrap() = new.clone();
        if gone { self.activate(&fallback); }
        if ms { self.ms_apply.store(true, SeqCst); }
        if bright { self.kb_bright.store(true, SeqCst); }
        if kb { self.kb_apply.store(true, SeqCst); }
        self.refresh_remaps();
        self.cfg_version.fetch_add(1, SeqCst);
        config::save(&new)
    }

    fn activate(&self, id: &str) {
        let dpi = { let c = self.cfg.read().unwrap(); let p = c.profile(id); (p.mouse.dpi, p.mouse.ratchet) };
        self.update(|s| { s.profile = id.into(); s.dpi = dpi.0; s.ratchet = dpi.1; });
        self.refresh_remaps();
        self.kb_apply.store(true, SeqCst);
        self.ms_apply.store(true, SeqCst);
    }

    /// Explicit choice: stays until the user picks another, except while a linked app is in front.
    pub fn choose_profile(&self, id: &str) {
        if !self.cfg.read().unwrap().profiles.iter().any(|p| p.id == id) { return; }
        *self.manual.lock().unwrap() = Some(id.into());
        // Locked: the lock moves to the profile picked, so the choice survives app switches and restarts.
        let locked = { let mut c = self.cfg.write().unwrap(); if c.lock.is_some() && c.lock.as_deref() != Some(id) { c.lock = Some(id.into()); Some(c.clone()) } else { None } };
        if let Some(c) = locked { self.cfg_version.fetch_add(1, SeqCst); let _ = config::save(&c); }
        self.activate(id);
        self.log(format!("Profile: {id}"));
    }

    /// A new battery reading; a change between charging and not is logged.
    fn set_battery(&self, kb: bool, b: Battery) {
        let was = { let s = self.st.lock().unwrap(); (if kb { &s.keyboard } else { &s.mouse }).battery.as_ref().map(|x| x.charging) };
        if was.is_some_and(|w| w != b.charging) { self.log(format!("{}: {} ({}%)", if kb { "Keyboard" } else { "Mouse" }, if b.charging { "charging started" } else { "on battery" }, b.percent)); }
        self.update(|s| if kb { s.keyboard.battery = Some(b) } else { s.mouse.battery = Some(b) });
    }

    /// Plays the game mode animation on the keyboard (on or off).
    pub fn game_anim(&self, on: bool) { *self.game_anim.lock().unwrap() = Some(on); self.log(format!("Game mode animation: {}", if on { "on" } else { "off" })); }

    pub fn set_bank(&self, b: u8) {
        self.update(|s| s.bank = b.min(2));
        self.refresh_remaps();
        self.kb_apply.store(true, SeqCst);
    }

    pub fn preview_off(&self) { *self.preview.lock().unwrap() = Some(Instant::now()); }

    /// Shows a look without saving it. Ends by itself if the window never says so.
    pub fn try_light(&self, l: Option<Lighting>) { *self.trying.lock().unwrap() = l.map(|l| (l, Instant::now())); }

    /// Runs the event lights once, so they can be seen without undocking.
    pub fn eve_demo(self: &Arc<Self>) {
        let me = self.clone();
        std::thread::spawn(move || {
            use eve::Kind::*;
            for (kind, amount, wait) in [(Undock, 0.0, 1600), (Jump, 0.0, 2000), (Dealt, 120.0, 400), (Dealt, 90.0, 600), (Hit, 60.0, 500), (Hit, 160.0, 500), (Hit, 220.0, 700), (Hit, 240.0, 900), (Tackled, 0.0, 1800), (Drain, 80.0, 1500), (Repair, 300.0, 1500), (Warning, 0.0, 1600), (Mining, 0.0, 1600), (Bounty, 9000.0, 0)] {
                let at = me.hook.now();
                me.eve.lock().unwrap().push(eve::Event { kind, amount, at });
                std::thread::sleep(Duration::from_millis(wait));
            }
        });
    }

    fn eve_log(self: Arc<Self>) {
        let dir = system::documents().join("EVE").join("logs").join("Gamelogs");
        let mut tail: Option<eve::Tail> = None;
        let mut told = Instant::now();
        let mut counts: HashMap<String, u32> = HashMap::new();
        while !self.quit.load(SeqCst) {
            std::thread::sleep(Duration::from_millis(150));
            let on = { let s = self.state(); let c = self.cfg.read().unwrap(); c.profile(&s.profile).banks[s.bank as usize].lighting.game.as_deref() == Some("eve") };
            if !on { if tail.take().is_some() { self.eve.lock().unwrap().clear(); } continue; }
            if tail.is_none() { self.log(if dir.is_dir() { "EVE: following the game log" } else { "EVE: no game log folder found" }); }
            let got = tail.get_or_insert_with(Default::default).poll(&dir);
            let now = self.hook.now();
            let mut e = self.eve.lock().unwrap();
            e.retain(|x| now - x.at < eve::LIFE);
            for (kind, amount) in got { *counts.entry(format!("{kind:?}")).or_default() += 1; e.push(eve::Event { kind, amount, at: now }); }
            let over = e.len().saturating_sub(600);
            e.drain(..over);
            drop(e);
            if told.elapsed() > Duration::from_secs(30) && !counts.is_empty() {
                told = Instant::now();
                let mut v: Vec<_> = counts.drain().map(|(k, n)| format!("{k} {n}")).collect();
                v.sort();
                self.log(format!("EVE events: {}", v.join(", ")));
            }
        }
    }

    /// `true` hands both devices back to their own memory and stops touching them.
    pub fn set_hands_off(&self, on: bool) {
        self.update(|s| s.hands_off = on);
        if on {
            self.kb_ready.store(false, SeqCst);
            std::thread::sleep(Duration::from_millis(150)); // let a frame in flight finish
            if let Some(k) = self.keyboard() { k.release(); }
            if let Some(m) = self.mouse() { m.release(); }
            self.runner.release_all("");
        } else {
            self.kb_init.store(true, SeqCst);
            self.ms_apply.store(true, SeqCst);
        }
    }
    fn hands_off(&self) -> bool { self.st.lock().unwrap().hands_off }

    pub fn record_start(&self) { self.hook.record_start(); self.update(|s| s.recording = true); }
    pub fn record_stop(&self) -> Vec<Step> { let v = self.hook.record_stop(); self.update(|s| s.recording = false); v }

    pub fn test(self: &Arc<Self>, a: Action) {
        let me = self.clone();
        std::thread::spawn(move || { let eff = me.runner.tap("test", &a); me.run_effect(eff); });
    }

    pub fn reconnect(&self) {
        *self.kb.write().unwrap() = None;
        *self.ms.write().unwrap() = None;
        self.update(|s| { s.keyboard.connected = false; s.mouse.connected = false; });
        self.rescan.store(true, SeqCst);
    }

    pub fn shutdown(&self) {
        if self.quit.swap(true, SeqCst) { return; }
        self.kb_ready.store(false, SeqCst);
        std::thread::sleep(Duration::from_millis(150));
        self.runner.release_all("");
        if let Some(k) = self.keyboard() { k.release(); }
        if let Some(m) = self.mouse() { m.release(); }
    }

    // ---- devices ---------------------------------------------------------------------------

    fn open(&self, chans: &mut HashMap<u16, Arc<Channel>>, pid: u16, mouse: bool) -> Option<Arc<Channel>> {
        if let Some(c) = chans.get(&pid) {
            if c.alive() { return Some(c.clone()); }
            chans.remove(&pid);
        }
        let tx = self.tx.clone();
        match Channel::open(pid, move |e| { let _ = tx.send(if mouse { In::Ms(e) } else { In::Kb(e) }); }) {
            Ok(c) => { chans.insert(pid, c.clone()); Some(c) }
            Err(e) => { self.log(format!("Interface {pid:04X}: {e}")); None }
        }
    }

    fn manager(self: Arc<Self>) {
        let mut chans: HashMap<u16, Arc<Channel>> = HashMap::new();
        let (mut not_kb, mut not_ms) = (Vec::<u16>::new(), Vec::<u16>::new());
        let (mut scan, mut batt, mut conf) = (Instant::now() - Duration::from_secs(99), Instant::now(), Instant::now() - Duration::from_secs(99));
        while !self.quit.load(SeqCst) {
            std::thread::sleep(Duration::from_millis(60));

            if conf.elapsed() > Duration::from_secs(4) {
                conf = Instant::now();
                let (g, o) = system::conflicts();
                let (og, oo) = { let s = self.st.lock().unwrap(); (s.ghub, s.options) };
                if (g, o) != (og, oo) {
                    self.update(|s| { s.ghub = g; s.options = o; });
                    // Whatever they left behind on the devices, put our settings back.
                    if og && !g { self.kb_init.store(true, SeqCst); }
                    if oo && !o { self.ms_apply.store(true, SeqCst); }
                }
            }

            if self.rescan.swap(false, SeqCst) || scan.elapsed() > Duration::from_secs(3) {
                scan = Instant::now();
                let mut pids: Vec<u16> = hid::list_paths().iter().filter_map(|p| hid::pid_of(p)).collect();
                pids.sort();
                pids.dedup();
                let here = |pid: u16| pids.contains(&pid);
                // Bluetooth devices each have their own id, so try every one present; remember which
                // turned out not to be a keyboard / mouse until it goes away.
                let bt: Vec<u16> = pids.iter().copied().filter(|&p| hid::is_bluetooth(p)).collect();
                not_kb.retain(|p| bt.contains(p));
                not_ms.retain(|p| bt.contains(p));
                self.scan_keyboard(&mut chans, &here, &bt, &mut not_kb);
                self.scan_mouse(&mut chans, &here, &bt, &mut not_ms);
            }

            if self.hands_off() { continue; }

            if let Some(k) = self.keyboard() {
                if self.kb_init.swap(false, SeqCst) {
                    match k.take_control() {
                        Ok(()) => { self.kb_ready.store(true, SeqCst); self.log("Keyboard under software control"); self.kb_apply.store(true, SeqCst); }
                        Err(e) => { self.log(format!("Keyboard setup: {e}")); self.kb_init.store(true, SeqCst); std::thread::sleep(Duration::from_millis(400)); }
                    }
                }
                if self.kb_apply.swap(false, SeqCst) {
                    let s = self.state();
                    let (dis, br) = { let c = self.cfg.read().unwrap(); (c.profile(&s.profile).game_keys.clone(), c.brightness) };
                    if !dis.is_empty() { self.log(format!("Game mode turns off: {}", dis.join(" "))); }
                    for (what, r) in [("bank light", k.set_bank_led(s.bank)), ("game mode keys", k.set_disabled(&dis)), ("brightness", if br > 0 && self.kb_bright.swap(false, SeqCst) { k.set_brightness(br) } else { Ok(()) })] {
                        if let Err(e) = r { self.log(format!("Keyboard {what}: {e}")); }
                    }
                }
            }
            if let Some(m) = self.mouse() {
                if self.ms_apply.swap(false, SeqCst) {
                    let c = self.mouse_cfg();
                    match m.apply(&c) {
                        Ok(()) => {
                            let own: Vec<&str> = c.buttons.iter().filter(|b| *b.1 != Action::Default).map(|b| b.0.as_str()).collect();
                            let got = m.dpi().map_or("?".into(), |v| v.to_string());
                            self.log(format!("Mouse set: {} DPI (mouse reads {got}), thumb wheel {:?}, own buttons: {}", c.dpi, c.thumb, own.join(" ")));
                            self.update(|s| { s.dpi = mx3::snap_dpi(c.dpi, m.dpi_range); s.ratchet = c.ratchet; });
                        }
                        Err(e) => {
                            self.log(format!("Mouse setup: {e}"));
                            // Asleep: the wake event or the next scan retries.
                            if !m.ch.ping(m.dev) { *self.ms.write().unwrap() = None; self.update(|s| s.mouse.connected = false); }
                            else { self.ms_apply.store(true, SeqCst); std::thread::sleep(Duration::from_millis(300)); }
                        }
                    }
                }
            }

            // Often enough that plugging a cable in shows within seconds (the charge animation).
            if batt.elapsed() > Duration::from_secs(5) {
                batt = Instant::now();
                if let Some(b) = self.keyboard().and_then(|k| k.battery()) { self.set_battery(true, b); }
                if let Some(b) = self.mouse().and_then(|m| m.battery()) { self.set_battery(false, b); }
            }
        }
    }

    fn scan_keyboard(&self, chans: &mut HashMap<u16, Arc<Channel>>, here: &dyn Fn(u16) -> bool, bt: &[u16], not_kb: &mut Vec<u16>) {
        self.scan_keyboard_g915(chans, here, bt, not_kb);
        if self.keyboard().is_some() { return; }
        // No G915: show a recognised keyboard we cannot drive yet.
        let razer = hid::list_paths_where(hid::is_razer).iter().filter_map(|p| hid::pid_of(p)).find_map(razer_keyboard);
        let s = self.state();
        match razer {
            Some(name) if !(s.keyboard.connected && s.keyboard.name == name) => {
                self.log(format!("Keyboard seen: {name} (view only)"));
                self.update(|s| s.keyboard = DeviceState { connected: true, name: name.into(), link: "USB cable".into(), battery: None, firmware: None, view_only: true });
            }
            None if s.keyboard.view_only && s.keyboard.connected => {
                self.log("Keyboard disconnected");
                self.update(|s| s.keyboard = DeviceState::default());
            }
            _ => {}
        }
    }

    fn scan_keyboard_g915(&self, chans: &mut HashMap<u16, Arc<Channel>>, here: &dyn Fn(u16) -> bool, bt: &[u16], not_kb: &mut Vec<u16>) {
        if let Some(k) = self.keyboard() {
            let upgrade = !k.wired && here(g915::PID_WIRED);
            if k.ch.alive() && here(k.ch.pid) && !upgrade { return; }
            *self.kb.write().unwrap() = None;
            self.runner.release_all("g");
            self.update(|s| s.keyboard.connected = false);
            self.log("Keyboard disconnected");
        }
        let mouse_pid = self.mouse().map(|m| m.ch.pid);
        let bt: Vec<u16> = bt.iter().copied().filter(|p| !not_kb.contains(p) && Some(*p) != mouse_pid).collect();
        for pid in [g915::PID_WIRED, g915::PID_LIGHTSPEED].into_iter().chain(bt) {
            if !here(pid) { chans.remove(&pid); continue; }
            let Some(ch) = self.open(chans, pid, false) else { continue };
            let k = match G915::connect(ch) {
                Ok(x) => x,
                Err(e) => {
                    // Only a device that answered and is something else is skipped until it goes away.
                    if hid::is_bluetooth(pid) { chans.remove(&pid); if matches!(e, PpError::Io(_)) { not_kb.push(pid); } }
                    continue;
                }
            };
            let k = Arc::new(k);
            let b = k.battery();
            let fw = k.firmware();
            let list: Vec<String> = k.features().iter().map(|(id, i)| format!("{id:04X}@{i}")).collect();
            self.log(format!("Keyboard connected: {}", list.join(" ")));
            if self.cfg.read().unwrap().brightness == 0 {
                if let Ok(v) = k.brightness() { self.cfg.write().unwrap().brightness = v.max(1); self.cfg_version.fetch_add(1, SeqCst); }
            }
            let link = k.link_name();
            self.log(format!("Keyboard link: {link}"));
            *self.kb.write().unwrap() = Some(k);
            self.update(|s| s.keyboard = DeviceState { connected: true, name: "G915".into(), link: link.into(), battery: b, firmware: fw, view_only: false });
            self.kb_ready.store(false, SeqCst);
            self.kb_init.store(true, SeqCst);
            return;
        }
    }

    fn scan_mouse(&self, chans: &mut HashMap<u16, Arc<Channel>>, here: &dyn Fn(u16) -> bool, bt: &[u16], not_ms: &mut Vec<u16>) {
        self.scan_mouse_mx(chans, here, bt, not_ms);
        if self.mouse().is_some() { return; }
        // No MX Master: a recognised mouse we cannot drive yet, by the name it gives. Each link is
        // asked once while it stays present.
        let s = self.state();
        let mut seen = self.seen_ms.lock().unwrap();
        if s.mouse.view_only && s.mouse.connected {
            let pid = seen.iter().find(|x| x.1.is_some()).map(|x| x.0);
            if pid.is_some_and(here) { return; }
            self.log("Mouse disconnected");
            self.update(|s| s.mouse = DeviceState::default());
        }
        seen.retain(|x| here(x.0));
        let kb_pid = self.keyboard().map(|k| k.ch.pid);
        for pid in mx3::OTHER_PIDS.iter().copied().chain(mx3::PIDS.iter().copied()).chain(bt.iter().copied()) {
            if !here(pid) || Some(pid) == kb_pid || seen.iter().any(|x| x.0 == pid) { continue; }
            let Some(ch) = self.open(chans, pid, true) else { continue };
            let devs: Vec<u8> = if hid::is_bluetooth(pid) { vec![0xFF] } else { (1..=6).collect() };
            let name = devs.into_iter().filter(|&d| ch.ping(d)).find_map(|d| ch.name(d).and_then(|n| mx3::view_only(&n)));
            seen.push((pid, name));
            if let Some(n) = name {
                let link = if hid::is_bluetooth(pid) { "Bluetooth" } else { "Lightspeed" };
                self.log(format!("Mouse seen: {n} over {link} ({pid:04X}, view only)"));
                self.update(|s| { s.mouse = DeviceState { connected: true, name: n.into(), link: link.into(), battery: None, firmware: None, view_only: true }; s.mouse_color = None; });
                return;
            }
        }
    }

    fn scan_mouse_mx(&self, chans: &mut HashMap<u16, Arc<Channel>>, here: &dyn Fn(u16) -> bool, bt: &[u16], not_ms: &mut Vec<u16>) {
        if let Some(m) = self.mouse() {
            if m.ch.alive() && here(m.ch.pid) { return; }
            *self.ms.write().unwrap() = None;
            self.runner.release_all("m:");
            self.update(|s| s.mouse.connected = false);
            self.log("Mouse disconnected");
        }
        let kb_pid = self.keyboard().map(|k| k.ch.pid);
        let bt: Vec<u16> = bt.iter().copied().filter(|p| !not_ms.contains(p) && Some(*p) != kb_pid).collect();
        for pid in mx3::PIDS.iter().copied().chain(bt) {
            if !here(pid) { chans.remove(&pid); continue; }
            let Some(ch) = self.open(chans, pid, true) else { continue };
            let m = match Mx3::connect(ch) {
                Ok(x) => x,
                Err(e) => {
                    // Only a device that answered and is something else is skipped until it goes away.
                    if hid::is_bluetooth(pid) { chans.remove(&pid); if matches!(e, PpError::Io(_)) { not_ms.push(pid); } }
                    continue;
                }
            };
            let m = Arc::new(m);
            let b = m.battery();
            let fw = m.firmware();
            self.log(format!("Mouse connected: {} (slot {}, {:.1} wheel units per step)", m.name, m.dev, m.thumb_unit));
            let link = if hid::is_bluetooth(pid) { "Bluetooth" } else if pid == 0xC548 { "Bolt" } else { "Unifying" };
            self.log(format!("Mouse link: {link} ({pid:04X})"));
            let name = m.name.clone();
            let range = m.dpi_range;
            self.log(format!("Mouse DPI: {} to {}, every {}", range.0, range.1, range.2));
            let model = m.model();
            *self.ms.write().unwrap() = Some(m);
            let color = model.and_then(|(_, ext)| mx3::finish(ext));
            self.log(format!("Mouse model: {}", model.map_or("unknown".into(), |(id, ext)| format!("{id:04X}, extended id {ext}, {}", color.unwrap_or("finish not known")))));
            self.update(|s| { s.mouse = DeviceState { connected: true, name, link: link.into(), battery: b, firmware: fw, view_only: false }; s.dpi_range = range; s.mouse_color = color.map(Into::into); });
            self.ms_apply.store(true, SeqCst);
            return;
        }
    }

    // ---- input -----------------------------------------------------------------------------

    fn input(self: Arc<Self>, rx: Receiver<In>, krx: Receiver<KeyEvent>) {
        let mut gmask = 0u32;
        let mut thumb = 0f32;
        let mut gesture: Option<(Action, i32, i32, bool)> = None;
        loop {
            select! {
                recv(krx) -> k => {
                    let Ok(k) = k else { return };
                    let src = format!("k:{}", KEYS[k.key].id);
                    if k.down { self.log(format!("Remapped key {}", KEYS[k.key].id)); }
                    let eff = if k.down { self.runner.press(&src, &k.action) } else { self.runner.release(&src) };
                    self.run_effect(eff);
                }
                recv(rx) -> m => match m {
                    Ok(In::Kb(e)) => self.on_keyboard(e, &mut gmask),
                    Ok(In::Ms(e)) => self.on_mouse(e, &mut thumb, &mut gesture),
                    Err(_) => return,
                },
            }
        }
    }

    fn mark(&self, name: &str, down: bool) {
        self.log(format!("{name} {}", if down { "pressed" } else { "released" }));
        self.update(|s| {
            s.pressed.retain(|p| p != name);
            if down { s.pressed.push(name.into()); }
        });
    }

    fn on_keyboard(&self, e: PpEvent, gmask: &mut u32) {
        match e {
            PpEvent::Gone => self.rescan.store(true, SeqCst),
            PpEvent::Link { up, .. } => {
                // Only the Lightspeed receiver announces links; a keyboard on cable or Bluetooth is not behind it.
                if self.keyboard().is_some_and(|k| k.wired || k.bt) { return; }
                self.log(format!("Keyboard link {}", if up { "up" } else { "down" }));
                if !up {
                    if self.keyboard().is_some_and(|k| !k.wired) {
                        *self.kb.write().unwrap() = None;
                        self.runner.release_all("g");
                        *gmask = 0;
                        self.update(|s| { s.keyboard.connected = false; s.pressed.clear(); });
                    }
                } else if self.keyboard().is_some() {
                    self.kb_init.store(true, SeqCst);
                } else {
                    self.rescan.store(true, SeqCst);
                }
            }
            PpEvent::Foreign { dev, feat, func } => {
                let Some(k) = self.keyboard().filter(|k| k.dev == dev) else { return };
                if k.feature_of(feat) == Some(g915::F_RGB) {
                    self.check_lights.store(true, SeqCst);
                    self.log(format!("Another program sent the keyboard a lighting command (function {func})"));
                }
            }
            PpEvent::Report { dev, feat, func, data } => {
                let Some(k) = self.keyboard().filter(|k| k.dev == dev) else { return };
                match (k.feature_of(feat), func) {
                    (Some(g915::F_GKEY), 0) => {
                        let mask = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
                        for g in 0..5usize {
                            let (was, is) = (*gmask >> g & 1 == 1, mask >> g & 1 == 1);
                            if was != is { self.on_gkey(g, is); }
                        }
                        *gmask = mask;
                    }
                    (Some(g915::F_MKEY), 0) => {
                        if let Some(b) = (0..3u8).find(|b| data[0] >> b & 1 == 1) { self.log(format!("M{} pressed", b + 1)); self.set_bank(b); }
                    }
                    (Some(g915::F_MR), 0) => if data[0] & 1 == 1 { self.log("MR pressed"); self.on_mr() },
                    (Some(g915::F_VOLTAGE), 0) => { let b = G915::decode_battery(&data); self.set_battery(true, b); }
                    (Some(g915::F_STATUS), 0) => { self.log("Keyboard restarted"); self.kb_init.store(true, SeqCst); }
                    (Some(g915::F_BRIGHT), 0) => {
                        let v = data[1].min(100);
                        self.log(format!("Brightness key: {v}%"));
                        if v > 0 { self.cfg.write().unwrap().brightness = v; self.cfg_version.fetch_add(1, SeqCst); }
                    }
                    (Some(g915::F_RGB), 1 | 8) => {}
                    (Some(g915::F_RGB), f) => self.log(format!("Lighting event {f}: {:02X?}", &data[..4])),
                    (id, f) => self.log(format!("Keyboard event {:04X}.{f}: {:02X?}", id.unwrap_or(feat as u16), &data[..6])),
                }
            }
        }
    }

    fn on_gkey(&self, g: usize, down: bool) {
        let src = format!("g{}", g + 1);
        self.mark(&src, down);
        if !down { let e = self.runner.release(&src); return self.run_effect(e); }
        if let Some(i) = KEYS.iter().position(|k| k.id == src) { self.hook.press_visual(i); }
        let (profile, bank) = { let s = self.st.lock().unwrap(); (s.profile.clone(), s.bank) };
        {
            let mut mr = self.mr.lock().unwrap();
            if mr.armed && mr.target.is_none() {
                mr.target = Some((profile, bank, g));
                drop(mr);
                self.record_start();
                return self.notice(format!("Recording G{}: type, then press MR", g + 1));
            }
        }
        let a = self.cfg.read().unwrap().profile(&profile).banks[bank as usize].gkeys[g].clone();
        let e = self.runner.press(&src, &a);
        self.run_effect(e);
    }

    fn on_mr(&self) {
        let mut mr = self.mr.lock().unwrap();
        if !mr.armed {
            *mr = Mr { armed: true, target: None };
            drop(mr);
            if let Some(k) = self.keyboard() { let _ = k.set_mr_led(true); }
            return self.notice("Press the G-key to record");
        }
        let target = std::mem::take(&mut *mr).target;
        drop(mr);
        if let Some(k) = self.keyboard() { let _ = k.set_mr_led(false); }
        let Some((p, b, g)) = target else { return self.notice("Recording cancelled") };
        let steps = self.record_stop();
        if steps.is_empty() { return self.notice("Nothing was recorded"); }
        let mut c = self.cfg.read().unwrap().clone();
        if let Some(p) = c.profiles.iter_mut().find(|x| x.id == p) {
            p.banks[b as usize].gkeys[g] = Action::Macro { steps, repeat: Default::default() };
        }
        match self.set_config(c) {
            Ok(()) => self.notice(format!("Macro saved to G{} (M{})", g + 1, b + 1)),
            Err(e) => self.notice(format!("Macro could not be saved: {e}")),
        }
    }

    fn on_mouse(&self, e: PpEvent, thumb: &mut f32, gesture: &mut Option<(Action, i32, i32, bool)>) {
        match e {
            PpEvent::Foreign { .. } => {}
            PpEvent::Gone => self.rescan.store(true, SeqCst),
            PpEvent::Link { dev, up } => {
                let Some(m) = self.mouse() else { if up { self.rescan.store(true, SeqCst); } return };
                if m.dev == dev && up { self.ms_apply.store(true, SeqCst); }
            }
            PpEvent::Report { dev, feat, func, data } => {
                let Some(m) = self.mouse().filter(|m| m.dev == dev) else { return };
                match (m.feature_of(feat), func) {
                    (Some(mx3::F_THUMB), 0) => self.on_thumb(&m, i16::from_be_bytes([data[0], data[1]]), thumb),
                    (Some(mx3::F_BUTTONS), 0) => {
                        let (down, up) = m.diff_buttons(&data);
                        for c in down {
                            let Some(n) = mx3::button_name(c) else { continue };
                            self.mark(n, true);
                            let a = self.mouse_cfg().buttons.get(n).cloned().unwrap_or_default();
                            if matches!(a, Action::Gesture { .. }) { *gesture = Some((a, 0, 0, false)); continue; }
                            let e = self.runner.press(&format!("m:{n}"), &a);
                            self.run_effect(e);
                        }
                        for c in up {
                            let Some(n) = mx3::button_name(c) else { continue };
                            self.mark(n, false);
                            if n == "gesture" {
                                if let Some((Action::Gesture { tap, .. }, _, _, fired)) = gesture.take() {
                                    if !fired { let e = self.runner.tap("m:gesture", &tap); self.run_effect(e); }
                                    continue;
                                }
                            }
                            let e = self.runner.release(&format!("m:{n}"));
                            self.run_effect(e);
                        }
                    }
                    (Some(mx3::F_BUTTONS), 1) => {
                        let Some((Action::Gesture { up, down, left, right, .. }, x, y, fired)) = gesture.as_mut() else { return };
                        *x += i16::from_be_bytes([data[0], data[1]]) as i32;
                        *y += i16::from_be_bytes([data[2], data[3]]) as i32;
                        if !*fired && x.abs().max(y.abs()) > 130 {
                            *fired = true;
                            self.log(format!("Gesture x {x:+} y {y:+}"));
                            let a = if x.abs() > y.abs() { if *x > 0 { right } else { left } } else if *y > 0 { down } else { up };
                            let a = (**a).clone();
                            let e = self.runner.tap("m:gesture", &a);
                            self.run_effect(e);
                        }
                    }
                    (Some(mx3::F_BATTERY), 0) => { let b = Mx3::decode_battery(&data); self.set_battery(false, b); }
                    (Some(mx3::F_STATUS), 0) => { self.log("Mouse woke up"); self.ms_apply.store(true, SeqCst); }
                    _ => {}
                }
            }
        }
    }

    fn on_thumb(&self, m: &Mx3, raw: i16, acc: &mut f32) {
        if raw == 0 { return; }
        let c = self.mouse_cfg();
        {
            // One line per turn of the wheel, not per step.
            let mut t = self.turn.lock().unwrap();
            let fresh = t.0.elapsed() > Duration::from_millis(600) || (t.1 > 0) != (raw > 0);
            *t = (Instant::now(), raw);
            drop(t);
            if fresh { self.log(format!("Thumb wheel {raw:+} ({:?})", c.thumb)); }
        }
        // Letting go of the wheel rocks it back a step or two; a reversal counts once it persists.
        {
            let mut d = self.thumb_dir.lock().unwrap();
            let (dir, at, back) = &mut *d;
            let sign = raw.signum() as i32;
            if *dir != 0 && sign != *dir && at.elapsed() < Duration::from_millis(350) {
                *back += raw.unsigned_abs() as u32;
                if *back < 4 { return; }
            }
            *d = (sign, Instant::now(), 0);
        }
        let units = raw as f32 * m.thumb_unit * c.thumb_speed * if c.thumb_invert { -1.0 } else { 1.0 };
        // Changing direction drops what was left of the old one.
        if *acc * units < 0.0 { *acc = 0.0; }
        *acc += units;
        let mut take = |step: f32| { let n = (*acc / step).trunc(); *acc -= n * step; n as i32 };
        match c.thumb {
            ThumbMode::Native => {}
            ThumbMode::Scroll => { let n = take(1.0); if n != 0 { actions::hwheel(n); } }
            ThumbMode::ScrollNotched => { let n = take(120.0); if n != 0 { actions::hwheel(n * 120); } }
            // Shift+wheel: wheel up scrolls left, so the sign flips.
            ThumbMode::ShiftScroll => { let n = take(120.0); if n != 0 { actions::wheel_with("lshift", -n * 120); } }
            ThumbMode::Zoom => { let n = take(120.0); if n != 0 { actions::wheel_with("lctrl", n * 120); } }
            ThumbMode::Volume => { let n = take(60.0); for _ in 0..n.abs().min(10) { let k = if n > 0 { "volup" } else { "voldown" }; actions::key(k, false); actions::key(k, true); } }
            ThumbMode::Tabs | ThumbMode::Custom => {
                let n = take(180.0);
                let tabs = MouseCfg::default();
                let a = match (c.thumb, n > 0) { (ThumbMode::Tabs, true) => &tabs.thumb_right, (ThumbMode::Tabs, false) => &tabs.thumb_left, (_, true) => &c.thumb_right, (_, false) => &c.thumb_left };
                for _ in 0..n.abs().min(3) { let e = self.runner.tap("m:thumb", a); self.run_effect(e); }
            }
        }
    }

    fn run_effect(&self, e: Option<Effectful>) {
        let Some(e) = e else { return };
        let dpi = |v: u16| {
            if let Some(m) = self.mouse() {
                match m.set_dpi(v) { Ok(()) => self.update(|s| s.dpi = mx3::snap_dpi(v, m.dpi_range)), Err(e) => self.log(format!("DPI: {e}")) }
            }
        };
        match e {
            Effectful::Profile(id) => self.choose_profile(&id),
            Effectful::Bank(b) => self.set_bank(b),
            Effectful::DpiShift(v) => dpi(v),
            Effectful::DpiRestore => dpi(self.mouse_cfg().dpi),
            Effectful::DpiCycle(v) if !v.is_empty() => {
                let cur = self.st.lock().unwrap().dpi;
                let i = v.iter().position(|d| *d == cur).map_or(0, |i| (i + 1) % v.len());
                dpi(v[i]);
                self.notice(format!("Pointer speed {} DPI", v[i]));
            }
            Effectful::DpiCycle(_) => {}
            Effectful::WheelMode => {
                let (c, r) = (self.mouse_cfg(), !self.st.lock().unwrap().ratchet);
                if let Some(m) = self.mouse() {
                    if m.set_wheel_mode(r, c.smartshift, c.threshold).is_ok() { self.update(|s| s.ratchet = r); }
                }
            }
            Effectful::LightsToggle => self.update(|s| s.lights_off = !s.lights_off),
            Effectful::Error(m) | Effectful::Notice(m) => self.notice(m),
        }
    }

    // ---- foreground app --------------------------------------------------------------------

    fn monitor(self: Arc<Self>) {
        let own = std::env::current_exe().ok().and_then(|p| Some(p.file_name()?.to_string_lossy().to_lowercase())).unwrap_or_default();
        let mut last = String::new();
        let (mut candidate, mut since) = (String::new(), Instant::now());
        while !self.quit.load(SeqCst) {
            std::thread::sleep(Duration::from_millis(250));
            let Some(exe) = system::foreground_exe() else { continue };
            if exe == own { continue; }
            // Alt+Tab and the taskbar bring Explorer forward for a moment: wait until focus settles.
            if exe != candidate { candidate = exe.clone(); since = Instant::now(); }
            if since.elapsed() < Duration::from_millis(600) { continue; }
            let changed = exe != last;
            if changed { last = exe.clone(); self.update(|s| s.exe = exe.clone()); }
            let c = self.cfg.read().unwrap();
            if let Some(id) = c.lock.clone().filter(|l| c.profiles.iter().any(|p| p.id == *l)) {
                drop(c);
                if id != self.st.lock().unwrap().profile { self.log(format!("Profile locked: {id}")); self.activate(&id); }
                continue;
            }
            if !c.auto_switch { continue; }
            let manual = self.manual.lock().unwrap().clone().filter(|m| c.profiles.iter().any(|p| p.id == *m));
            // A manual choice made while a linked app is in front holds until another app comes forward.
            let want = match c.for_exe(&exe) {
                Some(p) if changed => p.id.clone(),
                Some(_) => continue,
                None => manual.unwrap_or_else(|| c.profiles[0].id.clone()),
            };
            drop(c);
            if want != self.st.lock().unwrap().profile {
                self.log(format!("{exe} -> profile {want}"));
                self.activate(&want);
            }
        }
    }

    // ---- lighting --------------------------------------------------------------------------

    fn retake(&self, k: &G915, why: &str) {
        let power = k.power();
        let r = k.retake_lights();
        self.log(format!("Lighting control lost ({why}), {}: power {power:?}, {:.0} s since any input, battery {}; taken back: {r:?}", k.link_name(),
            system::idle_secs(), self.state().keyboard.battery.map_or("?".into(), |b| format!("{}%", b.percent))));
    }

    fn lights(self: Arc<Self>) {
        enum Anim { Crt, Glow, Fade, GameOn, GameOff }
        let t0 = Instant::now();
        let s0 = self.state();
        let mut phase = Phase::Awake;
        let mut anim: Option<(Anim, Instant, f32, Frame)> = None;
        let mut level = 1.0f32;
        let mut shown = lighting::black();
        let mut heal = Instant::now();
        // The check also keeps the keyboard from falling asleep, which shows as a flash of its stored
        // lighting when it wakes. After half an hour dark it may sleep, for the battery.
        let mut off_at = Instant::now();
        let mut was_off = false;
        let (mut first_idle, mut jumps) = (true, 0);
        let (mut idle, mut idle_at) = (0.0, Instant::now() - Duration::from_secs(9));
        let (mut frames, mut fps_at) = (0u32, Instant::now());
        let mut fails = 0u32;
        let mut scene = (s0.profile.clone(), s0.bank);
        let mut scene_at: Option<(Instant, usize)> = None;
        let mut pulse = Instant::now();
        while !self.quit.load(SeqCst) {
            let tick = Instant::now();
            if pulse.elapsed() > Duration::from_secs(10) {
                pulse = Instant::now();
                if let Some(k) = self.keyboard() {
                    let n = k.refused.swap(0, SeqCst);
                    if n > 0 { self.log(format!("Lighting: {n} refused commands repeated")); }
                }
            }
            let s = self.state();
            let (l, sl, eve_profile) = { let c = self.cfg.read().unwrap(); let p = c.profile(&s.profile); (p.banks[s.bank as usize].lighting.clone(), c.sleep.clone(), p.is_eve()) };
            let trial = { let mut t = self.trying.lock().unwrap(); if t.as_ref().is_some_and(|x| x.1.elapsed().as_secs() > 12) { *t = None; } t.as_ref().map(|x| x.0.clone()) };
            let l = trial.unwrap_or(l);
            if scene != (s.profile.clone(), s.bank) { scene = (s.profile.clone(), s.bank); scene_at = Some((tick, 0)); }
            let presses = self.hook.presses();
            let now = self.hook.now();
            let mut base = lighting::render(&l, t0.elapsed().as_secs_f32(), &presses, now);
            let game = l.game.as_deref() == Some("eve") && !matches!(l.mode, LightMode::Off | LightMode::Onboard);
            if game { base = eve::paint(base, &self.eve.lock().unwrap(), now, eve_profile.then_some(l.a)); }

            if idle_at.elapsed() > Duration::from_millis(150) {
                let (read, passed) = (system::idle_secs(), idle_at.elapsed().as_secs_f32());
                // Idling can only grow with the clock. Anything faster is a bad reading (or the PC slept).
                if first_idle || read <= idle + passed + 2.0 { idle = read; jumps = 0; } else {
                    jumps += 1;
                    if jumps == 1 { self.log(format!("Idle time jumped from {idle:.1} to {read:.1} s; waiting to see if it holds")); }
                    if jumps > 8 { idle = read; jumps = 0; }
                }
                first_idle = false;
                idle_at = Instant::now();
            }
            let preview = { let mut p = self.preview.lock().unwrap(); if p.is_some_and(|t| t.elapsed().as_secs_f32() > 2.2) { *p = None; } p.is_some() };
            let next = if preview || (sl.off_secs > 0 && idle >= sl.off_secs as f32) { Phase::Off } else if sl.dim_secs > 0 && idle >= sl.dim_secs as f32 { Phase::Dim } else { Phase::Awake };
            if next != phase {
                match (phase, next) {
                    (_, Phase::Off) if sl.off_anim == "crt" => anim = Some((Anim::Crt, tick, 0.95, shown.clone())),
                    (_, Phase::Off) => anim = Some((Anim::Fade, tick, 1.0, shown.clone())),
                    (Phase::Off, _) => { anim = Some((Anim::Glow, tick, 0.9, shown.clone())); level = 1.0; heal = tick - Duration::from_secs(60); }
                    _ => {}
                }
                if next == Phase::Off { off_at = tick; }
                self.log(format!("Lights: {phase:?} to {next:?}, {idle:.0} s since any input"));
                phase = next;
                self.update(|s| s.phase = next);
            }
            if let Some(on) = self.game_anim.lock().unwrap().take() {
                if phase != Phase::Off && !s.lights_off { anim = Some(if on { (Anim::GameOn, tick, 2.0, shown.clone()) } else { (Anim::GameOff, tick, 1.6, shown.clone()) }); }
            }
            let dark = s.lights_off;
            if dark != was_off && anim.is_none() && phase != Phase::Off {
                anim = Some(if dark { (Anim::Fade, tick, 0.5, shown.clone()) } else { (Anim::Glow, tick, 0.7, shown.clone()) });
            }
            was_off = dark;

            let goal = if phase == Phase::Dim { sl.dim_level as f32 / 100.0 } else { 1.0 };
            level += (goal - level) * 0.09;
            if (goal - level).abs() < 0.01 { level = goal; }

            let lit: Frame = if phase == Phase::Off || dark { lighting::black() } else if level < 1.0 { base.iter().map(|c| lighting::scale(*c, level)).collect() } else { base };
            let mut done = false;
            let frame = match &anim {
                Some((kind, at, dur, from)) => {
                    let p = (at.elapsed().as_secs_f32() / dur).min(1.0);
                    done = p >= 1.0;
                    match kind { Anim::Crt => lighting::crt_off(p, from), Anim::Glow => lighting::glow_on(p, &lit), Anim::Fade => lighting::fade(p, from, &lit), Anim::GameOn => lighting::game_on(p, &lit), Anim::GameOff => lighting::game_off(p, from, &lit) }
                }
                None => lit,
            };
            if done { anim = None; }

            if let Some(k) = self.keyboard().filter(|_| !s.hands_off && self.kb_ready.load(SeqCst)) {
                let own = l.mode == LightMode::Onboard && phase != Phase::Off && !dark && anim.is_none();
                if self.check_lights.swap(false, SeqCst) || heal.elapsed() > Duration::from_secs(2) && (phase != Phase::Off || off_at.elapsed() < Duration::from_secs(1800)) {
                    // Without software control the keyboard accepts colours and silently shows none of them.
                    // Only what is wrong is put right: resetting the effect blanks the keys for a moment.
                    heal = Instant::now();
                    {
                        match k.owns_lights() {
                            Ok(false) => self.retake(&k, "check"),
                            Ok(true) => match k.power() {
                                Ok(1) => {}
                                Ok(m) => { self.log(format!("Keyboard had lowered its LED power (mode {m})")); let _ = k.full_power(); k.repaint(); }
                                Err(e) => self.log(format!("Lighting check: {e}")),
                            },
                            Err(e) => self.log(format!("Lighting check: {e}")),
                        }
                    }
                }
                let r = if own { k.show_onboard().map(|_| 0) } else { k.show(&frame) };
                match r {
                    Ok(n) => {
                        fails = 0;
                        if n > 0 { frames += 1; }
                        if let Some((at, sum)) = &mut scene_at {
                            *sum += n;
                            if at.elapsed() > Duration::from_millis(1000) {
                                let hook = self.hook.status();
                                self.log(format!("M{} lighting: {sum} packets accepted in the first second, {:?}, {hook}, {} in front", s.bank + 1, l.mode, system::foreground_exe().unwrap_or_default()));
                                scene_at = None;
                            }
                        }
                    }
                    Err(e) if G915::lost_control(&e) && fails < 5 => {
                        fails += 1;
                        self.retake(&k, "refused");
                        std::thread::sleep(Duration::from_millis(50 * fails as u64));
                    }
                    Err(e) => {
                        fails += 1;
                        // Still refused: start over with the whole keyboard setup.
                        if fails % 10 == 0 { self.log("Lighting: setting the keyboard up again"); self.kb_init.store(true, SeqCst); }
                        if fails == 1 || fails % 20 == 0 { self.log(format!("Lighting: {e}")); }
                        std::thread::sleep(Duration::from_millis(if fails < 3 { 50 } else { 500 }));
                    }
                }
            }
            shown = frame.clone();
            *self.frame.lock().unwrap() = frame;
            if fps_at.elapsed() >= Duration::from_secs(1) {
                let f = std::mem::take(&mut frames);
                fps_at = Instant::now();
                if s.fps != f { self.update(|s| s.fps = f); }
            }
            let pressed = l.overlay.is_some() && presses.last().is_some_and(|p| now - p.1 < lighting::PRESS_MEMORY);
            let moving = anim.is_some() || l.mode == LightMode::Effect || pressed || game || level != goal;
            let budget = Duration::from_millis(if moving { 33 } else { 60 });
            std::thread::sleep(budget.saturating_sub(tick.elapsed()).max(Duration::from_millis(1)));
        }
    }

    pub fn layout() -> &'static [layout::Key] { KEYS }
}
