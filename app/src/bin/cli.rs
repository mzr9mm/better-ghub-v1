//! Hardware test tool. `bghub-cli <command>`; run without arguments for the list.
use bghub::config::MouseCfg;
use bghub::engine::Engine;
use bghub::g915::{self, G915};
use bghub::hidpp::{Channel, PpEvent};
use bghub::lighting::{self, Effect};
use bghub::mx3::{self, Mx3};
use std::sync::Arc;
use std::time::{Duration, Instant};

fn printer(tag: &'static str) -> impl Fn(PpEvent) + Send + Sync {
    move |e| println!("[{tag}] {e:02X?}")
}
fn keyboard() -> Arc<G915> {
    for pid in [g915::PID_WIRED, g915::PID_LIGHTSPEED] {
        if let Ok(ch) = Channel::open(pid, printer("kb")) {
            for _ in 0..4 {
                if let Ok(k) = G915::connect(ch.clone()) { return Arc::new(k); }
            }
        }
    }
    panic!("keyboard not found");
}
fn mouse() -> Arc<Mx3> {
    for &pid in mx3::PIDS {
        if let Ok(ch) = Channel::open(pid, printer("ms")) {
            for _ in 0..8 {
                if let Ok(m) = Mx3::connect(ch.clone()) { return Arc::new(m); }
                std::thread::sleep(Duration::from_millis(500));
            }
        }
    }
    panic!("mouse not found (move it to wake it)");
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let secs = |i: usize, d: u64| a.get(i).and_then(|s| s.parse().ok()).unwrap_or(d);
    match a.first().map(String::as_str) {
        Some("info") => {
            let k = keyboard();
            println!("keyboard wired={} features={:04X?}", k.wired, k.features());
            println!("battery {:?}\nhost {:?} slot {:?} brightness {:?}", k.battery(), k.host_mode(), k.active_slot(), k.brightness());
            println!("rgb sw {:02X?}\nrgb power {:02X?}\nrgb powercfg {:02X?}", k.call(g915::F_RGB, 5, &[0]), k.call(g915::F_RGB, 8, &[0]), k.call(g915::F_RGB, 7, &[0]));
            for (c, n) in [(0u8, 4u8), (1, 7)] {
                for i in 0..n { println!("cluster {c} effect {i}: {:02X?}", k.call(g915::F_RGB, 0, &[c, i, 0]).map(|r| r[..8].to_vec())); }
            }
            for s in k.slots().unwrap() { println!("{s:?}"); }
            let m = mouse();
            println!("mouse {} slot {} unit {}", m.name, m.dev, m.thumb_unit);
            println!("battery {:?} dpi {:?} wheel {:?}", m.battery(), m.dpi(), m.wheel_mode());
            for (n, c) in mx3::BUTTONS { println!("{n}: {:02X?}", m.diverted(*c)); }
        }
        Some("lights") => {
            let k = keyboard();
            println!("take control: {:?}  power {:?}", k.take_control(), k.full_power());
            let sig = lighting::from_keys(&lighting::preset("signature"));
            let t = Instant::now();
            println!("full frame: {:?} packets in {:?}", k.show(&sig), t.elapsed());
            let (t, mut n, mut bad, mut worst) = (Instant::now(), 0, 0, Duration::ZERO);
            while t.elapsed() < Duration::from_secs(secs(1, 5)) {
                let f = Instant::now();
                match k.show(&lighting::effect(Effect::Aurora, t.elapsed().as_secs_f32(), 60, [0; 3], [0; 3], &[], 0.0)) { Ok(_) => n += 1, Err(e) => { bad += 1; println!("{e}"); } }
                worst = worst.max(f.elapsed());
            }
            println!("aurora: {:.1} fps, {bad} failed, worst frame {worst:?}", n as f32 / t.elapsed().as_secs_f32());
            println!("restore: {:?}", k.show(&sig));
            std::thread::sleep(Duration::from_secs(1));
            k.release();
        }
        Some("mouse") => {
            let m = mouse();
            let before = (m.dpi(), m.wheel_mode());
            println!("before {before:?}");
            let mut c = MouseCfg { dpi: 1000, ..Default::default() };
            c.buttons.insert("back".into(), bghub::config::Action::Disabled);
            println!("apply {:?}", m.apply(&c));
            println!("after dpi {:?} wheel {:?} back {:02X?} gesture {:02X?} thumb {:02X?}", m.dpi(), m.wheel_mode(), m.diverted(0x53), m.diverted(0xC3), m.call(mx3::F_THUMB, 1, &[]));
            println!("listening"); std::thread::sleep(Duration::from_secs(secs(1, 1)));
            m.release();
            if let (Ok(d), Ok((r, t))) = before { println!("restored {:?} {:?}", m.set_dpi(d), m.set_wheel_mode(r, t != 0xFF, t)); }
        }
        Some("frameend") => {
            let k = keyboard();
            k.take_control().unwrap();
            println!("init {:?}", k.call(g915::F_RGB, 1, &[1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]));
            for p in [&[0u8; 16][..], &[0, 0, 1, 0, 0], &[1], &[0xFF]] {
                let mut one = [0u8; 16];
                one[..5].copy_from_slice(&[0x01, 255, 0, 0, 0xFF]);
                println!("set {:?}", k.call(g915::F_PERKEY, 1, &one).map(|r| r[..5].to_vec()));
                println!("end {p:02X?} {:?}", k.call(g915::F_PERKEY, 7, p).map(|r| r[..5].to_vec()));
            }
            for f in [0u8, 2, 3, 4, 5] { println!("fn {f}: {:02X?}", k.call(g915::F_PERKEY, f, &[0, 0, 0])); }
            k.release();
        }
        Some("fixture") => {
            let mut c = bghub::config::Config::default();
            c.brightness = 60;
            let presets: Vec<_> = lighting::PRESETS.iter().map(|(id, n)| serde_json::json!({ "id": id, "name": n, "keys": lighting::preset(id) })).collect();
            let extra: Vec<_> = bghub::actions::EXTRA.iter().map(|x| serde_json::json!([x.0, x.1])).collect();
            c.add_eve();
            let mk = |e: Effect| bghub::config::Lighting { mode: bghub::config::LightMode::Effect, effect: e, ..Default::default() };
            let mut loops = serde_json::Map::new();
            for n in ["aurora", "plasma", "rain", "ember", "starlight", "breathing", "scanner", "wave", "cycle", "ripple", "reactive", "nebula", "shockwave", "water", "lightning", "fireworks", "gravity", "heat", "comet", "energy"] {
                let e: Effect = serde_json::from_value(n.into()).unwrap();
                loops.insert(n.into(), serde_json::json!(lighting::loop_frames(&mk(e))));
            }
            if let Some(p) = a.get(1) { std::fs::write(p, serde_json::to_string(&loops).unwrap()).unwrap(); }
            println!("{}", serde_json::json!({ "config": c, "layout": bghub::layout::KEYS, "presets": presets, "extra": extra, "autostart": false }));
        }
        // power <flags> <events> <reply: none|0..3>: how the firmware reports activity.
        Some("power") => {
            let k = keyboard();
            let n = |i: usize, d: u8| a.get(i).and_then(|s| s.parse().ok()).unwrap_or(d);
            k.call(g915::F_ONBOARD, 1, &[2]).unwrap();
            println!("sw {:?}", k.call(g915::F_RGB, 5, &[1, n(1, 3), n(2, 7)]).map(|r| r[..4].to_vec()));
            if let Some(m) = a.get(3).and_then(|s| s.parse::<u8>().ok()) { println!("power set {m}: {:?}", k.call(g915::F_RGB, 8, &[1, m]).map(|r| r[..4].to_vec())); }
            std::thread::sleep(Duration::from_secs(6));
            println!("power {:?}", k.call(g915::F_RGB, 8, &[0]).map(|r| r[..4].to_vec()));
            k.release();
        }
        Some("engine") => {
            let e = Engine::start(bghub::config::Config::default());
            let t = Instant::now();
            let mut shown = 0;
            while t.elapsed() < Duration::from_secs(secs(1, 20)) {
                std::thread::sleep(Duration::from_millis(200));
                let l = e.logs();
                for x in l.iter().skip(shown) { println!("{x}"); }
                shown = l.len();
            }
            println!("{:#?}", e.state());
            e.shutdown();
        }
        // What the firmware answers to lighting commands in each control and power state.
        Some("refusals") => {
            let k = keyboard();
            let i = k.features().iter().find(|f| f.0 == g915::F_PERKEY).unwrap().1;
            let probe = |what: &str| {
                let fx = k.call(g915::F_RGB, 1, &[1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]).map(|_| ());
                let pk = k.ch.request(k.dev, i, 1, &[0x01, 255, 0, 0, 0xFF]).map(|_| ());
                let end = k.ch.request(k.dev, i, 7, &[]).map(|_| ());
                println!("{what}: effect {fx:?}  per-key {pk:?}  frame end {end:?}  sw {:02X?}  power {:?}", k.call(g915::F_RGB, 5, &[0]).map(|r| r[..3].to_vec()), k.power());
            };
            for m in [1u8, 2, 3, 0] { println!("set power {m}: {:?}", k.call(g915::F_RGB, 8, &[1, m]).map(|r| r[..3].to_vec())); std::thread::sleep(Duration::from_millis(400)); probe(&format!("power {m}")); }
            let _ = k.full_power();
            println!("software control off {:?}", k.call(g915::F_RGB, 5, &[1, 0, 0]).map(|_| ())); std::thread::sleep(Duration::from_millis(300)); probe("no software control");
            println!("onboard mode {:?}", k.call(g915::F_ONBOARD, 1, &[1]).map(|_| ())); std::thread::sleep(Duration::from_millis(300)); probe("onboard mode");
            println!("sw control while onboard {:?}", k.call(g915::F_RGB, 5, &[1, 3, 5]).map(|_| ())); probe("onboard mode + software control");
            println!("brightness 0 {:?}", k.set_brightness(0)); std::thread::sleep(Duration::from_millis(300)); probe("brightness 0");
            let _ = k.set_brightness(50);
            println!("restore {:?}", k.take_control());
            probe("restored");
        }
        // Takes software control away, to see the app notice and take it back.
        Some("drop") => { let k = keyboard(); println!("{:?}", k.call(g915::F_RGB, 5, &[1, 0, 0]).map(|_| ())); }
        // idle [secs]: reads the firmware's own lighting timeouts, or sets both.
        Some("idle") => {
            let k = keyboard();
            println!("before {:02X?}", k.call(g915::F_RGB, 7, &[0]).map(|r| r[..8].to_vec()));
            if let Some(v) = a.get(1).and_then(|s| s.parse::<u16>().ok()) {
                let [h, l] = v.to_be_bytes();
                println!("set {:02X?}", k.call(g915::F_RGB, 7, &[1, 0, 0, h, l, h, l]).map(|r| r[..8].to_vec()));
                println!("after {:02X?}", k.call(g915::F_RGB, 7, &[0]).map(|r| r[..8].to_vec()));
            }
        }
        // watch [secs]: polls power mode and control, printing every change and event.
        Some("watch") => {
            let k = keyboard();
            let (t, mut last) = (Instant::now(), String::new());
            while t.elapsed() < Duration::from_secs(secs(1, 60)) {
                let now = format!("power {:?} owns {:?}", k.power(), k.owns_lights());
                if now != last { println!("{:6.1} {now}", t.elapsed().as_secs_f32()); last = now; }
                std::thread::sleep(Duration::from_millis(250));
            }
        }
        Some("idlerace") => println!("reads, inputs, ahead, most ms: {:?}", bghub::system::idle_race(secs(1, 20) as f32)),
        // Counts what the EVE reader recognises in the logs already on disk.
        Some("evelog") => {
            let mut n = std::collections::BTreeMap::new();
            for f in std::fs::read_dir(bghub::system::documents().join("EVE/logs/Gamelogs")).unwrap().flatten() {
                for l in String::from_utf8_lossy(&std::fs::read(f.path()).unwrap()).lines() {
                    if let Some((k, _)) = bghub::eve::parse(l) { *n.entry(format!("{k:?}")).or_insert(0) += 1; }
                }
            }
            println!("{n:?}");
        }
        // Listens without sending anything; BGHUB_TRACE=1 shows replies meant for other programs too.
        Some("sniff") => {
            let _ch = [g915::PID_WIRED, g915::PID_LIGHTSPEED].into_iter().find_map(|p| Channel::open(p, printer("kb")).ok()).expect("keyboard not found");
            std::thread::sleep(Duration::from_secs(secs(1, 60)));
        }
        _ => println!("refusals | sniff [s] | info | lights [s] | mouse [s] | engine [s]"),
    }
}
