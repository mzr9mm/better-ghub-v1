use crate::lighting::{self, Effect, Rgb};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Step {
    Down { key: String },
    Up { key: String },
    Delay { ms: u32 },
    Text { text: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    #[default]
    Once,
    Hold,
    Toggle,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Action {
    /// Whatever the control does without us.
    #[default]
    Default,
    Disabled,
    /// Held for as long as the control is held.
    Keys { keys: Vec<String> },
    Macro { steps: Vec<Step>, #[serde(default)] repeat: Repeat },
    Text { text: String },
    Launch { target: String, #[serde(default)] args: String },
    Command { command: String },
    Mouse { button: String },
    Profile { id: String },
    Bank { bank: u8 },
    DpiCycle { steps: Vec<u16> },
    DpiShift { dpi: u16 },
    WheelMode,
    LightsToggle,
    /// Mutes or unmutes the default microphone in Windows.
    MicMute,
    Gesture { tap: Box<Action>, up: Box<Action>, down: Box<Action>, left: Box<Action>, right: Box<Action> },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LightMode {
    Keys,
    Effect,
    /// The keyboard plays what its own memory holds.
    Onboard,
    Off,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Lighting {
    pub mode: LightMode,
    pub keys: BTreeMap<String, Rgb>,
    pub effect: Effect,
    pub speed: u8,
    pub a: Rgb,
    pub b: Rgb,
    /// Key-press effect laid over the picture.
    pub overlay: Option<Effect>,
    /// Game whose events are shown on top: "eve".
    pub game: Option<String>,
}
impl Default for Lighting {
    fn default() -> Self {
        Self { mode: LightMode::Keys, keys: lighting::preset("signature"), effect: Effect::Aurora, speed: 45, a: [0, 200, 255], b: [255, 60, 40], overlay: None, game: None }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Bank {
    pub lighting: Lighting,
    pub gkeys: [Action; 5],
    pub remaps: BTreeMap<String, Action>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ThumbMode {
    /// Smooth WM_MOUSEHWHEEL
    Scroll,
    /// Whole-notch WM_MOUSEHWHEEL for apps that ignore partial deltas
    ScrollNotched,
    /// Shift + vertical wheel for apps without horizontal wheel support
    ShiftScroll,
    Zoom,
    Volume,
    Tabs,
    Custom,
    Native,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct MouseCfg {
    pub dpi: u16,
    pub ratchet: bool,
    pub smartshift: bool,
    pub threshold: u8,
    pub wheel_invert: bool,
    pub thumb: ThumbMode,
    pub thumb_speed: f32,
    pub thumb_invert: bool,
    pub thumb_left: Action,
    pub thumb_right: Action,
    /// middle, back, forward, gesture, shift
    pub buttons: BTreeMap<String, Action>,
}
impl Default for MouseCfg {
    fn default() -> Self {
        let keys = |k: &[&str]| Box::new(Action::Keys { keys: k.iter().map(|s| s.to_string()).collect() });
        let mut buttons = BTreeMap::new();
        for b in ["middle", "back", "forward", "shift"] {
            buttons.insert(b.to_string(), Action::Default);
        }
        buttons.insert(
            "gesture".into(),
            Action::Gesture { tap: keys(&["lwin", "tab"]), up: keys(&["lwin", "up"]), down: keys(&["lwin", "d"]), left: keys(&["lctrl", "lwin", "left"]), right: keys(&["lctrl", "lwin", "right"]) },
        );
        Self {
            dpi: 1300,
            ratchet: true,
            smartshift: true,
            threshold: 46,
            wheel_invert: false,
            thumb: ThumbMode::Scroll,
            thumb_speed: 1.0,
            thumb_invert: false,
            thumb_left: *keys(&["lctrl", "lshift", "tab"]),
            thumb_right: *keys(&["lctrl", "tab"]),
            buttons,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub apps: Vec<String>,
    pub banks: [Bank; 3],
    pub mouse: MouseCfg,
    /// Keys that do nothing while this profile is active. Blocked by the keyboard hook; the list is also
    /// sent to the keyboard (4522), which on its own did not stop the Win key on the G915.
    pub disabled_keys: Vec<String>,
    /// Game mode: keys the G915 itself turns off while its game mode button is lit (4522).
    #[serde(default = "game_keys")]
    pub game_keys: Vec<String>,
}
fn game_keys() -> Vec<String> { vec!["lwin".into(), "rwin".into(), "menu".into()] }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Sleep {
    pub dim_secs: u32,
    pub dim_level: u8,
    pub off_secs: u32,
    /// "crt" or "fade"
    pub off_anim: String,
}
impl Default for Sleep {
    fn default() -> Self {
        Self { dim_secs: 120, dim_level: 25, off_secs: 300, off_anim: "crt".into() }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Preset {
    pub name: String,
    pub keys: BTreeMap<String, Rgb>,
    /// Everything, for presets saved since v1.1; older ones hold colours only.
    pub lighting: Option<Lighting>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub theme: String,
    pub auto_switch: bool,
    pub start_hidden: bool,
    /// 0 = not chosen yet: the keyboard's own level is adopted on first connect.
    pub brightness: u8,
    pub sleep: Sleep,
    pub presets: Vec<Preset>,
    /// Gallery items starred by the owner.
    pub favorites: Vec<String>,
    /// The first profile is the default one and always exists.
    pub profiles: Vec<Profile>,
    /// Finish of the mouse picture: "auto" (read from the mouse), "midgrey" or "graphite".
    pub mouse_color: String,
    /// Integrations turned on in Settings; each shows a switch on Home ("eve" = EVE Online events).
    pub integrations: Vec<String>,
    /// A profile locked by the owner: it stays whatever app is in front, and after a restart.
    pub lock: Option<String>,
}
impl Default for Config {
    fn default() -> Self {
        let mut p = Profile { id: "default".into(), name: "Desktop".into(), ..Default::default() };
        let keys = |k: &[&str]| Action::Keys { keys: k.iter().map(|s| s.to_string()).collect() };
        // Matches what the owner's keyboard already holds in onboard slot 1 (G1 = Task Manager).
        p.banks[0].gkeys = [keys(&["lctrl", "lshift", "esc"]), Action::Default, keys(&["f3"]), keys(&["f4"]), keys(&["f5"])];
        p.banks[1].lighting = Lighting { mode: LightMode::Effect, effect: Effect::Aurora, ..Default::default() };
        p.banks[2].lighting = Lighting { mode: LightMode::Effect, effect: Effect::Ripple, a: [255, 255, 255], b: [0, 110, 255], ..Default::default() };
        Self { theme: "dark".into(), auto_switch: true, start_hidden: false, brightness: 0, sleep: Sleep::default(), presets: vec![], favorites: vec![], profiles: vec![p], mouse_color: "auto".into(), integrations: vec!["eve".into()], lock: None }
    }
}

impl Profile {
    pub fn is_eve(&self) -> bool { self.id == "eve" || self.apps.iter().any(|a| a.eq_ignore_ascii_case("exefile.exe")) }
    /// What each key should do on a bank. Ignoring a key wins over remapping it.
    pub fn key_actions(&self, bank: usize) -> BTreeMap<String, Action> {
        let mut m = self.banks[bank].remaps.clone();
        m.extend(self.disabled_keys.iter().map(|k| (k.clone(), Action::Disabled)));
        m
    }
}

impl Config {
    pub fn profile(&self, id: &str) -> &Profile {
        self.profiles.iter().find(|p| p.id == id).unwrap_or(&self.profiles[0])
    }
    pub fn for_exe(&self, exe: &str) -> Option<&Profile> {
        self.profiles.iter().skip(1).find(|p| p.apps.iter().any(|a| a.eq_ignore_ascii_case(exe)))
    }
    /// EVE Online: a copy of the first profile that sends no input at all, only light.
    pub fn add_eve(&mut self) -> bool {
        if self.profiles.iter().any(|p| p.id == "eve") { return false; }
        let mut p = self.profiles[0].clone();
        p.id = "eve".into();
        p.name = "EVE Online".into();
        p.apps = vec!["exefile.exe".into()];
        p.disabled_keys.clear();
        for b in p.mouse.buttons.values_mut() { *b = Action::Default; }
        p.mouse.thumb = ThumbMode::Native;
        for q in &mut self.profiles { q.apps.retain(|a| !a.eq_ignore_ascii_case("exefile.exe")); }
        let look = |a, b, speed| Lighting { mode: LightMode::Effect, effect: Effect::Nebula, a, b, speed, game: Some("eve".into()), keys: lighting::preset("deepspace"), overlay: None };
        let looks = [look([0, 150, 255], [90, 30, 200], 25), look([255, 50, 20], [110, 0, 60], 40), look([0, 220, 170], [200, 130, 20], 20)];
        for (b, l) in p.banks.iter_mut().zip(looks) { *b = Bank { lighting: l, ..Default::default() }; }
        self.profiles.push(p);
        true
    }
    pub fn sanitize(mut self) -> Self {
        if self.profiles.is_empty() {
            self.profiles = Config::default().profiles;
        }
        self.brightness = self.brightness.min(100);
        for p in &mut self.profiles {
            // Any value; the mouse driver rounds it to what the sensor can do.
            p.mouse.dpi = p.mouse.dpi.clamp(50, 26000);
            p.mouse.threshold = p.mouse.threshold.clamp(1, 254);
            if !p.mouse.thumb_speed.is_finite() {
                p.mouse.thumb_speed = 1.0;
            }
            p.mouse.thumb_speed = p.mouse.thumb_speed.clamp(0.1, 10.0);
        }
        self
    }
}

pub fn dir() -> PathBuf {
    PathBuf::from(std::env::var_os("APPDATA").unwrap_or_else(|| ".".into())).join("Better G-Hub")
}

/// A file that fails to parse is kept aside, never overwritten.
pub fn load() -> (Config, Option<String>) {
    let path = dir().join("config.json");
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(_) => return (Config::default(), None),
    };
    match serde_json::from_str::<Config>(&text) {
        Ok(c) => (c.sanitize(), None),
        Err(e) => {
            let kept = dir().join(format!("config.broken-{}.json", chrono::Local::now().format("%Y%m%d-%H%M%S")));
            let _ = std::fs::rename(&path, &kept);
            (Config::default(), Some(format!("Settings could not be read ({e}). The old file is kept at {}", kept.display())))
        }
    }
}

pub fn save(c: &Config) -> Result<(), String> {
    let d = dir();
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let tmp = d.join("config.json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, d.join("config.json")).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn config_survives_a_round_trip() {
        let c = Config::default();
        let s = serde_json::to_string(&c).unwrap();
        assert_eq!(serde_json::from_str::<Config>(&s).unwrap(), c);
    }
    #[test]
    fn ignored_keys_win_over_remaps_on_every_bank() {
        let mut p = Config::default().profiles.remove(0);
        p.banks[0].remaps.insert("lwin".into(), Action::Keys { keys: vec!["a".into()] });
        p.disabled_keys = vec!["lwin".into()];
        for b in 0..3 { assert_eq!(p.key_actions(b)["lwin"], Action::Disabled); }
    }
    #[test]
    fn eve_profile_sends_no_input() {
        let mut c = Config::default();
        assert!(c.add_eve());
        assert!(!c.add_eve());
        let p = c.for_exe("ExeFile.exe").unwrap();
        assert!(p.banks.iter().all(|b| b.remaps.is_empty() && b.gkeys.iter().all(|g| *g == Action::Default) && b.lighting.game.as_deref() == Some("eve")));
        assert!(p.mouse.buttons.values().all(|a| *a == Action::Default) && p.mouse.thumb == ThumbMode::Native && p.disabled_keys.is_empty());
        assert_eq!(c.profiles[0].banks, Config::default().profiles[0].banks);
    }
    #[test]
    fn missing_fields_fall_back() {
        let c: Config = serde_json::from_str(r#"{"profiles":[{"id":"x","name":"X"}]}"#).unwrap();
        assert_eq!(c.profiles[0].banks.len(), 3);
        assert_eq!(serde_json::from_str::<Config>(r#"{"profiles":[]}"#).unwrap().sanitize().profiles.len(), 1);
    }
}
