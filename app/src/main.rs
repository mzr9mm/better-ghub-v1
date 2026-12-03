#![windows_subsystem = "windows"]
use bghub::actions::EXTRA;
use bghub::config::{self, Action, Config, Step};
use bghub::engine::{Engine, State as EngineState};
use bghub::layout::KEYS;
use bghub::lighting::{self, PRESETS};
use bghub::onboard::{self, Edit, Slot};
use bghub::system;
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::Ordering::SeqCst;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

type E<'a> = State<'a, Arc<Engine>>;

#[derive(Serialize)]
struct Boot { config: Config, state: EngineState, layout: Value, presets: Value, extra: Value, autostart: bool }

#[tauri::command]
fn boot(e: E) -> Boot {
    Boot {
        config: e.cfg.read().unwrap().clone(),
        state: e.state(),
        layout: serde_json::to_value(KEYS).unwrap_or_default(),
        presets: PRESETS.iter().map(|(id, name)| json!({ "id": id, "name": name, "keys": lighting::preset(id) })).collect(),
        extra: EXTRA.iter().map(|x| json!([x.0, x.1])).collect(),
        autostart: system::autostart(),
    }
}
/// The current frame, for a window that opened after the last change was announced.
#[tauri::command]
fn frame(e: E) -> Vec<u8> { e.frame().concat() }
#[tauri::command]
fn get_config(e: E) -> Config { e.cfg.read().unwrap().clone() }
#[tauri::command]
fn set_config(app: AppHandle, e: E, config: Config) -> Result<(), String> { match_title_bar(&app, &config.theme); e.set_config(config) }
#[tauri::command]
fn choose_profile(e: E, id: String) { e.choose_profile(&id) }
#[tauri::command]
fn game_anim(e: E, on: bool) { e.game_anim(on) }
#[tauri::command]
fn set_bank(e: E, bank: u8) { e.set_bank(bank) }
#[tauri::command]
fn preview_off(e: E) { e.preview_off() }
#[tauri::command]
fn try_light(e: E, lighting: Option<config::Lighting>) { e.try_light(lighting) }
#[tauri::command]
async fn loop_frames(lighting: config::Lighting) -> Vec<u8> { lighting::loop_frames(&lighting) }
#[tauri::command]
fn eve_demo(e: E) { e.inner().eve_demo() }
#[tauri::command]
fn add_eve_profile(e: E) -> Result<(), String> {
    let mut c = e.cfg.read().unwrap().clone();
    if c.add_eve() { e.set_config(c)?; }
    Ok(())
}
#[tauri::command]
fn set_hands_off(e: E, on: bool) { e.set_hands_off(on) }
#[tauri::command]
fn reconnect(e: E) { e.reconnect() }
#[tauri::command]
fn test_action(e: E, action: Action) { e.inner().test(action) }
#[tauri::command]
fn record_start(e: E) { e.record_start() }
#[tauri::command]
fn record_stop(e: E) -> Vec<Step> { e.record_stop() }
#[tauri::command]
fn logs(e: E) -> Vec<String> { e.logs() }
#[tauri::command]
async fn window_exes() -> Vec<String> { system::window_exes() }
#[tauri::command]
fn set_autostart(on: bool) -> Result<(), String> { system::set_autostart(on) }
#[tauri::command]
async fn stop_conflict(which: String) -> Vec<String> { system::stop(if which == "ghub" { system::GHUB } else { system::OPTIONS }) }

fn backups() -> PathBuf { config::dir().join("backups") }

#[derive(Serialize)]
struct Memory { slots: Vec<Slot>, active: u8, host: bool, backups: Vec<String> }

fn list_backups() -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(backups()).into_iter().flatten().flatten().map(|f| f.file_name().to_string_lossy().into_owned()).filter(|n| n.ends_with(".json")).collect();
    v.sort();
    v.reverse();
    v
}
fn kb(e: &Engine) -> Result<Arc<bghub::g915::G915>, String> { e.keyboard().ok_or_else(|| "The keyboard is not connected.".into()) }

#[tauri::command]
async fn onboard_read(app: AppHandle) -> Result<Memory, String> {
    let e: Arc<Engine> = app.state::<Arc<Engine>>().inner().clone();
    let k = kb(&e)?;
    let s = |e: bghub::hidpp::PpError| e.to_string();
    Ok(Memory { slots: k.slots().map_err(s)?, active: k.active_slot().map_err(s)?, host: k.host_mode().map_err(s)?, backups: list_backups() })
}

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02X}")).collect() }

fn make_backup(e: &Engine) -> Result<String, String> {
    let sectors = kb(e)?.backup()?;
    if !(1..=3).all(|i| onboard::valid(&sectors[i])) { return Err("A stored profile fails its checksum, so it was not backed up.".into()); }
    let name = format!("g915-{}.json", chrono::Local::now().format("%Y-%m-%d-%H%M%S"));
    std::fs::create_dir_all(backups()).map_err(|e| e.to_string())?;
    let body = json!({ "device": "G915", "sector_size": onboard::SECTOR, "sectors": sectors.iter().map(|s| hex(s)).collect::<Vec<_>>() });
    let path = backups().join(&name);
    std::fs::write(&path, serde_json::to_vec_pretty(&body).unwrap_or_default()).map_err(|e| e.to_string())?;
    // Prove the file is usable before anyone relies on it.
    if load_backup(&name)?.iter().zip(&sectors).any(|(a, b)| a != b) { return Err("The backup file does not match the keyboard.".into()); }
    Ok(name)
}
fn load_backup(name: &str) -> Result<Vec<Vec<u8>>, String> {
    if name.contains(['/', '\\', ':']) { return Err("Invalid backup name.".into()); }
    let v: Value = serde_json::from_slice(&std::fs::read(backups().join(name)).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let list = v["sectors"].as_array().ok_or("Not a keyboard backup.")?;
    list.iter()
        .map(|s| {
            let s = s.as_str().filter(|s| s.is_ascii()).ok_or("Not a keyboard backup.")?;
            (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).map_err(|e| e.to_string())).collect()
        })
        .collect()
}

#[tauri::command]
async fn onboard_backup(app: AppHandle) -> Result<String, String> { make_backup(app.state::<Arc<Engine>>().inner()) }

/// Always backs up first, writes, then reads back. A failed write is rolled back.
#[tauri::command]
async fn onboard_write(app: AppHandle, slot: u8, edit: Edit) -> Result<String, String> {
    let e: Arc<Engine> = app.state::<Arc<Engine>>().inner().clone();
    if slot > 2 { return Err("There are three slots.".into()); }
    let k = kb(&e)?;
    let name = make_backup(&e)?;
    let sector = slot as u16 + 1;
    let old = k.read_sector(sector).map_err(|e| e.to_string())?;
    let new = onboard::encode(&old, &edit)?;
    if new == old { return Ok(name); }
    if let Err(err) = k.write_sector(sector, &new) {
        return Err(match k.write_sector(sector, &old) {
            Ok(()) => format!("Writing failed ({err}). The previous profile was put back."),
            Err(e2) => format!("Writing failed ({err}) and so did restoring ({e2}). Use Restore with {name}."),
        });
    }
    e.log(format!("Onboard slot {} written and verified", slot + 1));
    Ok(name)
}

#[tauri::command]
async fn onboard_restore(app: AppHandle, name: String) -> Result<(), String> {
    let e: Arc<Engine> = app.state::<Arc<Engine>>().inner().clone();
    let s = load_backup(&name)?;
    if s.len() < 4 || !(1..=3).all(|i| onboard::valid(&s[i])) { return Err("This backup is damaged.".into()); }
    let k = kb(&e)?;
    for i in 1..=3u16 { k.write_sector(i, &s[i as usize])?; }
    e.log(format!("Onboard memory restored from {name}"));
    Ok(())
}
#[tauri::command]
async fn onboard_select(app: AppHandle, slot: u8) -> Result<(), String> {
    let e: Arc<Engine> = app.state::<Arc<Engine>>().inner().clone();
    kb(&e)?.set_active_slot(slot).map_err(|e| e.to_string())
}
#[tauri::command]
fn open_folder() -> Result<(), String> {
    std::fs::create_dir_all(config::dir()).map_err(|e| e.to_string())?;
    std::process::Command::new("explorer.exe").arg(config::dir()).spawn().map(|_| ()).map_err(|e| e.to_string())
}
#[tauri::command]
fn quit(app: AppHandle) { leave(&app) }

fn leave(app: &AppHandle) {
    app.state::<Arc<Engine>>().shutdown();
    app.exit(0);
}
fn match_title_bar(app: &AppHandle, theme: &str) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.set_theme(Some(if theme == "light" { tauri::Theme::Light } else { tauri::Theme::Dark })); }
}
fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        // Tauri's own raw-input registration is per process: it would steal the keyboard feed from
        // hooks.rs and silence the keyboard hook while this window is focused.
        .device_event_filter(tauri::DeviceEventFilter::Always)
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .setup(|app| {
            // Started here, after the single-instance check, so a second launch never touches the devices.
            let (cfg, warn) = config::load();
            let hidden = cfg.start_hidden || std::env::args().any(|a| a == "--hidden");
            match_title_bar(app.handle(), &cfg.theme);
            let engine = Engine::start(cfg);
            if let Some(w) = warn { engine.notice(w); }
            app.manage(engine.clone());

            let open = MenuItem::with_id(app, "open", "Open Better G-Hub", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit and hand devices back", true, None::<&str>)?;
            let mut tray = TrayIconBuilder::with_id("tray").tooltip("Better G-Hub").menu(&Menu::with_items(app, &[&open, &quit])?).show_menu_on_left_click(false);
            if let Some(i) = app.default_window_icon() { tray = tray.icon(i.clone()); }
            tray.on_menu_event(|app, ev| match ev.id.as_ref() { "open" => show(app), "quit" => leave(app), _ => {} })
                .on_tray_icon_event(|t, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev { show(t.app_handle()); }
                })
                .build(app)?;
            if !hidden { show(app.handle()); }

            let h = app.handle().clone();
            std::thread::spawn(move || {
                let (mut v, mut c) = (0, engine.cfg_version.load(SeqCst));
                let mut last = vec![];
                loop {
                    std::thread::sleep(Duration::from_millis(50));
                    let n = engine.version.load(SeqCst);
                    if n != v { v = n; let _ = h.emit("state", engine.state()); }
                    let n = engine.cfg_version.load(SeqCst);
                    if n != c { c = n; let _ = h.emit("config", ()); }
                    if h.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false)) {
                        let f = engine.frame();
                        if f != last { let _ = h.emit("frame", f.concat()); last = f; }
                    } else {
                        last.clear();
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|w, ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            boot, frame, get_config, set_config, choose_profile, game_anim, set_bank, preview_off, try_light, loop_frames, eve_demo, add_eve_profile, set_hands_off, reconnect, test_action, record_start, record_stop, logs, window_exes,
            set_autostart, stop_conflict, onboard_read, onboard_backup, onboard_write, onboard_restore, onboard_select, open_folder, quit
        ])
        .run(tauri::generate_context!())
        .expect("Better G-Hub could not start");
}
