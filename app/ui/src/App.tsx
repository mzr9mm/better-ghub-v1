import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pencil, Upload } from 'lucide-react';
import { ArrowLeft, BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Bluetooth, Cable, ChevronRight, Copy, Cpu, FolderOpen, Gamepad2, Gauge, Joystick, Keyboard as KbIcon, Layers, Lightbulb, Moon, MousePointerClick, Palette, Play, Plus, Power, Radio, RefreshCw, Repeat2, Settings as Cog, Trash2, Undo2, Unplug, Zap, type LucideIcon } from 'lucide-react';
import { Home, Lock, LockOpen, X } from 'lucide-react';
import { describe, hex, invoke, keyName, listen, setExtra, toUsage, usageName, type Action, type AppState, type Bank, type Boot, type Config, type Device, type Key, type BoardLight, type Lighting, type Memory, type MouseCfg, type Profile, type Rgb } from './api';
import { ActionEditor, Card, DpiSlider, mouseDpi, Color, Confirm, KeyCapture, Segments, Select, Slider, Toggle } from './controls';
import { Keyboard } from './Keyboard';
import { applyLook, EFFECTS, Gallery, items, LAYERS, same, soleColour } from './Gallery';
import { Mouse, PARTS } from './Mouse';
import { StageImg, usePlates } from './StageImg';
import { FINISHES, kbModelOf, kbPoint, MAT_T, MOUSE_MID, mouseModelOf, mousePoint, mouseView, PAD, PAD_AT, Stage3D, StageSlot, useModels, type MouseColor, type Spot, type V3, type View } from './Stage3D';
import { ANCHORS } from './MouseStage';

type Page = 'home' | 'keyboard' | 'mouse' | 'profiles' | 'settings';
/** Where to land on a page when coming from a shortcut on Home. */
interface Intent { tab?: string; g?: number }
interface Ctx { boot: Boot; cfg: Config; st: AppState; profile: Profile; bank: Bank; edit: (f: (c: Config) => void) => void; editProfile: (f: (p: Profile) => void) => void; editBank: (f: (b: Bank) => void) => void; go: (p: Page, i?: Intent) => void; intent?: Intent; fail: (e: unknown) => void }

const THUMB: [string, string][] = [['scroll', 'Scroll sideways (smooth)'], ['scrollNotched', 'Scroll sideways (whole notches)'], ['shiftScroll', 'Shift + wheel'], ['zoom', 'Zoom'], ['volume', 'Volume'], ['tabs', 'Switch tabs'], ['custom', 'Custom actions'], ['native', 'Hardware default']];
const thumbName = (t: string) => THUMB.find(x => x[0] === t)?.[1] ?? t;

function Batt({ d }: { d: Device }) {
  if (!d.connected) return null;
  if (!d.battery) return <span className="batt none">{d.link}</span>;
  const b = d.battery, I = b.charging ? BatteryCharging : b.percent > 60 ? BatteryFull : b.percent > 20 ? BatteryMedium : BatteryLow;
  return <span className={'batt' + (b.charging ? ' charge' : b.percent <= 20 ? ' low' : '')} title={b.charging && b.percent === 0 ? 'Charging' : b.detail} aria-label={b.charging && b.percent === 0 ? 'Charging' : undefined}><I size={17} />{b.charging && b.percent === 0 ? '' : b.percent + '%'}</span>;
}

export default function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [st, setSt] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>('home');
  const intent = useRef<Intent | undefined>();
  const go = useCallback((p: Page, i?: Intent) => { intent.current = i; setPage(p); }, []);
  const models = useModels();
  const plates = usePlates();
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [error, setError] = useState('');
  const cfgRef = useRef<Config | null>(null);
  const timer = useRef<number>();
  const fail = useCallback((e: unknown) => setToast({ text: String(e instanceof Error ? e.message : e), bad: true }), []);

  useEffect(() => {
    invoke<Boot>('boot').then(b => { setExtra(b.extra); setBoot(b); setCfg(b.config); cfgRef.current = b.config; mouseDpi.range = b.state.dpi_range; setSt(b.state); }).catch(e => setError(String(e)));
    let seen = 0;
    const offs = [
      listen<AppState>('state', s => { mouseDpi.range = s.dpi_range; setSt(s); if (s.notice_id > seen) { if (s.notice) setToast({ text: s.notice, bad: false }); seen = s.notice_id; } }),
      // The engine changed the settings itself (macro key, brightness key).
      listen('config', () => { if (!timer.current) invoke<Config>('get_config').then(c => { cfgRef.current = c; setCfg(c); }); }),
    ];
    return () => offs.forEach(o => o.then(f => f()));
  }, []);
  useEffect(() => { if (cfg) document.documentElement.dataset.theme = cfg.theme; }, [cfg?.theme]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); } }, [toast]);

  const edit = useCallback((f: (c: Config) => void) => {
    const c = structuredClone(cfgRef.current!);
    f(c);
    cfgRef.current = c;
    setCfg(c);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; invoke('set_config', { config: cfgRef.current }).catch(fail); }, 80);
  }, [fail]);

  if (error) return <div className="fatal"><h1>Better G-Hub could not start</h1><p>{error}</p></div>;
  if (!boot || !cfg || !st) return <div className="fatal" aria-busy="true" />;
  const profile = cfg.profiles.find(p => p.id === st.profile) ?? cfg.profiles[0];
  const ctx: Ctx = {
    boot, cfg, st, profile, bank: profile.banks[st.bank], edit, go, fail, intent: intent.current,
    editProfile: f => edit(c => { const p = c.profiles.find(p => p.id === profile.id); if (p) f(p); }),
    editBank: f => edit(c => { const p = c.profiles.find(p => p.id === profile.id); if (p) f(p.banks[st.bank]); }),
  };
  const online = +st.keyboard.connected + +st.mouse.connected;
  return (
    <div className="app">
      <header className="bar">
        {/* Always there: jump between the desk and each device. */}
        <nav className="devnav" aria-label="Devices">
          <button className={page === 'home' ? 'on' : ''} aria-current={page === 'home' ? 'page' : undefined} onClick={() => go('home')}>
            <Home size={16} /><span><b>Desk</b><small>{online} of 2 connected</small></span>
          </button>
          {([['keyboard', st.keyboard, kbName(st.keyboard), KbIcon], ['mouse', st.mouse, mouseName(st.mouse), MousePointerClick]] as const).map(([id, d, name, I]) => (
            <button key={id} className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
              <I size={16} /><span><b>{name}<i className={'dot' + (d.connected ? ' live' : '')} aria-label={d.connected ? 'connected' : 'not connected'} /></b><small>{navLine(d)}</small></span>
            </button>
          ))}
        </nav>
        <div className="grow" />
        {cfg.auto_switch && st.exe && !cfg.lock && <span className="exe hint">In front: {st.exe}</span>}
        {page !== 'profiles' && page !== 'settings' && <div className={'prof' + (cfg.lock ? ' locked' : '')}>
          <label><span>Profile</span><select value={profile.id} onChange={e => invoke('choose_profile', { id: e.target.value })}>{cfg.profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <button className="icon box lock" aria-pressed={!!cfg.lock} title={cfg.lock ? 'Locked: this profile stays, whatever app is in front, also after a restart. Click to let apps switch it again.' : 'Lock this profile: it stays, whatever app is in front, also after a restart'}
            aria-label={cfg.lock ? 'Unlock profile' : 'Lock profile'} onClick={() => edit(c => { c.lock = c.lock ? null : profile.id; })}>{cfg.lock ? <Lock size={16} /> : <LockOpen size={16} />}</button>
        </div>}
        {(page === 'home' || page === 'keyboard') && <Segments label="M bank" value={String(st.bank)} options={[['0', 'M1'], ['1', 'M2'], ['2', 'M3']]} onChange={b => invoke('set_bank', { bank: +b })} />}
        <button className={'btn' + (page === 'profiles' ? ' on' : '')} aria-current={page === 'profiles' ? 'page' : undefined} onClick={() => go('profiles')}><Layers size={16} /> Profiles</button>
        <button className={'btn' + (page === 'settings' ? ' on' : '')} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><Cog size={16} /> Settings</button>
      </header>
      <div className="banners">
        {st.hands_off && <div className="banner"><span>The devices are running on their own memory. Better G-Hub is not touching them.</span><button className="btn primary" onClick={() => invoke('set_hands_off', { on: false })}>Take control</button></div>}
        {(st.ghub || st.options) && !st.hands_off && (
          <div className="banner warn">
            <span>{st.ghub && st.options ? 'G HUB and Options+ are' : st.ghub ? 'G HUB is' : 'Options+ is'} also running and will fight over the devices.</span>
            {st.ghub && <button className="btn" onClick={() => invoke<string[]>('stop_conflict', { which: 'ghub' }).catch(fail)}>Stop G HUB</button>}
            {st.options && <button className="btn" onClick={() => invoke<string[]>('stop_conflict', { which: 'options' }).catch(fail)}>Stop Options+</button>}
          </div>
        )}
      </div>
      <main key={page}>
        {page === 'home' && <HomePage {...ctx} />}
        {page === 'keyboard' && <KeyboardPage {...ctx} />}
        {page === 'mouse' && <MousePage {...ctx} />}
        {page === 'profiles' && <ProfilesPage {...ctx} />}
        {page === 'settings' && <SettingsPage {...ctx} />}
      </main>
      {plates && <StageImg geo={plates} theme={cfg.theme} mouseColor={finish(cfg, st)} mouseHere={st.mouse.connected && !st.hands_off} kbHere={st.keyboard.connected && !st.hands_off} layout={boot.layout} bank={st.bank} recording={st.recording} pressed={st.pressed}
        mouseModel={mouseModelOf(st.mouse.name)} kbModel={kbModelOf(st.keyboard.name)} kbLink={st.keyboard.link} mouseLink={st.mouse.link}
        mouseCable={st.mouse.connected && !!st.mouse.battery?.charging} mouseCharging={!!st.mouse.battery?.charging}
        kbCable={st.keyboard.connected && (st.keyboard.link === 'USB cable' || !!st.keyboard.battery?.charging || kbModelOf(st.keyboard.name) === 'deathstalker')} kbCharging={!!st.keyboard.battery?.charging} />}
      {plates === null && (models.mouse || models.keyboard) && <Stage3D mouseColor={finish(cfg, st)} mouseHere={st.mouse.connected && !st.hands_off} kbHere={st.keyboard.connected && !st.hands_off} layout={boot.layout} bank={st.bank} recording={st.recording} pressed={st.pressed}
        mouseModel={mouseModelOf(st.mouse.name)} kbModel={kbModelOf(st.keyboard.name)} kbLink={st.keyboard.link}
        mouseCable={st.mouse.connected && !!st.mouse.battery?.charging} mouseCharging={!!st.mouse.battery?.charging}
        kbCable={st.keyboard.connected && (st.keyboard.link === 'USB cable' || !!st.keyboard.battery?.charging || kbModelOf(st.keyboard.name) === 'deathstalker')} kbCharging={!!st.keyboard.battery?.charging} />}
      <div aria-live="polite">{toast && <div className={'toast' + (toast.bad ? ' bad' : '')}>{toast.text}</div>}</div>
    </div>
  );
}

/** One short status line under a device in the header. */
const navLine = (d: Device) => !d.connected ? 'Not connected' : d.battery ? `${d.link} · ${d.battery.charging ? (d.battery.percent ? `charging ${d.battery.percent}%` : 'charging') : d.battery.percent + '%'}` : d.link;
/** Names shown for the devices: what they call themselves, or the ones the app was made for. */
const kbName = (d?: Device | null) => d?.name || 'G915';
const mouseName = (d?: Device | null) => d?.name || 'MX Master 3';
const LINKS: Record<string, LucideIcon> = { 'USB cable': Cable, Lightspeed: Zap, Bluetooth };
function LinkLine({ d }: { d: Device }) {
  const I = !d.connected ? Unplug : LINKS[d.link] ?? Radio;
  return <span className={'linkline' + (d.connected ? '' : ' off')}><I size={16} />{d.connected ? d.link : 'Asleep or out of range'}</span>;
}

/** Mouse finish: the setting, or what the mouse reported, or grey. */
const finish = (cfg: Config, st: AppState): MouseColor => {
  const list = FINISHES[mouseModelOf(st.mouse.name)];
  if (!list.length) return 'graphite';
  const want = cfg.mouse_color && cfg.mouse_color !== 'auto' ? cfg.mouse_color : st.mouse_color ?? list[0][0];
  // The light finish of one model stands for the light finish of the other (Mid Grey <-> Pale Grey).
  return want === 'graphite' ? 'graphite' : list[0][0];
};
/** Charging, as one line: "Charging, 45%" or "Charging" when the level is not known yet. */
const chargeText = (b: { percent: number; charging: boolean }) => b.percent === 0 ? 'Charging' : `Charging, ${b.percent}%`;
/** Integrations that add a switch to Home once turned on in Settings. Each lives in the bank's lighting. */
export const INTEGRATIONS: { id: string; name: string; hint: string; on: (l: Lighting) => boolean; set: (l: Lighting, on: boolean) => void }[] = [
  { id: 'eve', name: 'EVE Online events', hint: "Damage, repairs, tackle, jumps and bounties from EVE's own log files light the keyboard.", on: l => l.game === 'eve', set: (l, on) => { l.game = on ? 'eve' : null; } },
];
const shown = (cfg: Config) => INTEGRATIONS.filter(i => (cfg.integrations ?? ['eve']).includes(i.id));

// Home: the desk from straight above, fitted to the pad.
const HOME_VIEW: View = { target: [PAD_AT[0], 0, PAD_AT[2]], az: 0, el: 89, dist: 1, fit: [PAD[0] + 0.05, PAD[1] + 0.05] };
const devLine = (d: Device) => !d.connected ? 'Asleep or out of range' : (d.battery ? `${d.link}, ${d.battery.charging ? chargeText(d.battery).toLowerCase() : d.battery.percent + '%'}` : d.link) + (d.view_only ? ' · view only' : '');
const at = (p: V3) => p.map(n => n.toFixed(4)).join(',');

function HomePage(c: Ctx) {
  const { cfg, st, profile, go } = c;
  const models = useModels();
  const [hot, setHot] = useState<'keyboard' | 'mouse' | null>(null);
  if (models.mouse === false && models.keyboard === false) return <HomeCards {...c} />;
  const m = profile.mouse;
  const light = st.lights_off ? 'Lights off' : st.phase === 'awake' ? `Lights ${cfg.brightness}%` : st.phase === 'dim' ? 'Lights dimmed' : 'Lights asleep';
  const pad = [profile.name, `M${st.bank + 1} · ${light}`, `${st.dpi} DPI · ${st.ratchet ? (m.smartshift ? 'SmartShift' : 'Ratchet') : 'Free spin'}`, cfg.auto_switch && st.exe ? `${st.exe} in front` : ''].filter(Boolean);
  return (
    <div className="home">
      <div className="home-stage">
        <StageSlot shot="home" view={HOME_VIEW} padText={pad} onDevice={d => go(d)} onHover={setHot} hot={hot} />
        {/* Each device's name and state, printed on the felt; pointing at it (or its device) makes both glow. */}
        {([['keyboard', 'kb', kbPoint(0.2, -1.25, MAT_T), st.keyboard, kbName(st.keyboard)], ['mouse', 'mouse', [MOUSE_MID[0], MAT_T, MOUSE_MID[2] + 0.085] as V3, st.mouse, mouseName(st.mouse)]] as const).map(([id, cls, p, d, name]) => (
          <button key={id} className={'padmark ' + cls + (hot === id ? ' hot' : '')} data-at={at(p)} onClick={() => go(id)} onMouseEnter={() => setHot(id)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(id)} onBlur={() => setHot(null)}>
            <b>{name}</b><span>{devLine(d)}</span>
          </button>
        ))}
        <div className="home-top">
          {st.hands_off
            ? <button className="btn primary" onClick={() => invoke('set_hands_off', { on: false })}><Power size={14} /> Take control</button>
            : <Confirm ask="Hand both devices back to their own memory?" onYes={() => invoke('set_hands_off', { on: true })}><Unplug size={14} /> Release devices</Confirm>}
        </div>
      </div>
    </div>
  );
}

/** Home without the 3D files: the drawn devices in cards. */
function HomeCards({ boot, cfg, st, profile, bank, go }: Ctx) {
  const has3d = false;
  const l = bank.lighting;
  const layer = l.overlay ? ` + ${EFFECTS.find(e => e[0] === l.overlay)?.[1]}` : l.game === 'eve' ? ' + EVE events' : '';
  const light = l.mode === 'keys' ? 'Custom colours' + layer : l.mode === 'effect' ? EFFECTS.find(e => e[0] === l.effect)?.[1] + layer : l.mode === 'onboard' ? 'Keyboard memory' : 'Off';
  const device = (d: Device, page: Page, name: string, kind: string, art: React.ReactNode, facts: React.ReactNode) => (
    <section className={'card device' + (d.connected ? '' : ' gone')}>
      <div className="head"><LinkLine d={d} /><Batt d={d} /></div>
      <button className="open" aria-label={`Set up ${name}`} onClick={() => go(page)}>{art}</button>
      <div><div className="foot"><h2>{name}</h2><span className="tag">{kind}</span><button className="icon" aria-label={`Open ${name}`} onClick={() => go(page)}><ChevronRight size={18} /></button></div><dl className="facts">{facts}</dl></div>
    </section>
  );
  return (
    <div className="scroll"><div className="page">
      <div className="homebar">
        <span>{st.hands_off ? 'Both devices run on their own memory.' : ''}</span>
        {st.hands_off
          ? <button className="btn primary" onClick={() => invoke('set_hands_off', { on: false })}><Power size={14} /> Take control</button>
          : <Confirm ask="Hand both devices back to their own memory?" onYes={() => invoke('set_hands_off', { on: true })}><Unplug size={14} /> Release devices</Confirm>}
      </div>
      <div className="devices">
        {device(st.keyboard, 'keyboard', kbName(st.keyboard), 'Keyboard', <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live />, <>
          <div><dt>Lighting</dt><dd>{st.lights_off ? 'Switched off' : st.phase === 'off' ? 'Asleep' : st.phase === 'dim' ? `${light}, dimmed` : light}</dd></div>
          {bank.gkeys.map((g, i) => <div key={i}><dt>G{i + 1}</dt><dd>{g.type === 'default' ? 'Free' : describe(g, cfg.profiles)}</dd></div>)}
        </>)}
        {device(st.mouse, 'mouse', mouseName(st.mouse), 'Mouse', has3d ? null : <Mouse buttons={profile.mouse.buttons} thumb="" pressed={st.pressed} profiles={cfg.profiles} />, <>
          <div><dt>Pointer</dt><dd>{st.dpi} DPI</dd></div>
          <div><dt>Wheel</dt><dd>{st.ratchet ? (profile.mouse.smartshift ? 'SmartShift' : 'Ratchet') : 'Free spin'}</dd></div>
          <div><dt>Thumb wheel</dt><dd>{thumbName(profile.mouse.thumb)}</dd></div>
          <div><dt>Gesture</dt><dd>{describe(profile.mouse.buttons.gesture, cfg.profiles)}</dd></div>
        </>)}
      </div>
    </div></div>
  );
}

const GROUPS: [string, (k: Key) => boolean][] = [['All', () => true], ['Letters', k => k.group === 'alpha'], ['Numbers', k => k.group === 'num'], ['F row', k => k.group === 'fn'], ['Modifiers', k => k.group === 'mod'], ['WASD', k => ['w', 'a', 's', 'd'].includes(k.id)], ['Arrows', k => k.group === 'arrow'], ['Navigation', k => k.group === 'nav'], ['Numpad', k => k.group === 'pad'], ['G-keys', k => k.group === 'g'], ['Media', k => k.group === 'media'], ['Logo', k => k.group === 'logo']];
const SWATCHES: Rgb[] = [[255, 255, 255], [255, 0, 0], [255, 90, 0], [255, 180, 0], [225, 255, 0], [0, 255, 40], [0, 215, 255], [0, 110, 255], [110, 30, 255], [255, 20, 140], [0, 0, 0]];

// Camera on the keyboard page.
const KB: Record<'top' | 'flat' | 'g', View> = {
  top: { target: kbPoint(11.9, 3.7, 0.0), az: 0, el: 68, dist: 0.47 },
  // Straight down, fitted: Remap and Game mode.
  flat: { target: kbPoint(11.97, 3.3, 0.0), az: 0, el: 89, dist: 0.5, fit: [0.5, 0.24] },
  g: { target: kbPoint(4.6, 3.4, 0.0), az: 0, el: 64, dist: 0.36 },
};
/** M1-M3 on the 3D board switch banks; anything else goes to the page. */
const bankOr = (f: (id: string, drag: boolean) => void) => (id: string, drag: boolean) => { const m = /^m([123])$/.exec(id); if (m) { if (!drag) invoke('set_bank', { bank: +m[1] - 1 }); } else if (id !== 'mr') f(id, drag); };

type KTab = 'light' | 'presets' | 'gkeys' | 'remap' | 'game' | 'onboard';
function KeyboardPage(c: Ctx) {
  const three = !!useModels().keyboard;
  const [tab, setTab] = useState<KTab>(((c.intent?.tab === 'device' ? 'light' : c.intent?.tab) as KTab) ?? 'light');
  return (
    <div className="detail">
      <Rail value={tab} onChange={setTab} items={[['light', 'Lighting', Lightbulb], ['presets', 'Presets', Palette], ['gkeys', 'G-keys', Gamepad2], ['remap', 'Remap keys', Repeat2], ['game', 'Game mode', Joystick], ['onboard', 'On the keyboard', Cpu]]} />
      <div className={'scroll kbscroll' + (tab === 'game' ? ' gamepage' : '')} key={tab}><div className="page">
        {tab === 'light' && <LightTab {...c} three={three} toPresets={() => setTab('presets')} />}
        {tab === 'presets' && <PresetsTab {...c} three={three} />}
        {tab === 'gkeys' && <GTab {...c} three={three} />}
        {tab === 'remap' && <RemapTab {...c} three={three} />}
        {tab === 'game' && <GameTab {...c} three={three} />}
        {tab === 'onboard' && <MemoryTab {...c} three={three} />}
      </div></div>
    </div>
  );
}

/** Battery, link and firmware of one device, as G HUB shows them. */
function About({ d, rows }: { d: Device; rows: [string, string][] }) {
  const b = d.battery;
  return (
    <Card title="Device" icon={Cpu}>
      <dl className="facts bare">
        <div><dt>Battery</dt><dd>{!d.connected ? 'Not connected' : b ? (b.charging ? <span className="charging"><BatteryCharging size={15} />{chargeText(b)}</span> : `${b.percent}%`) : 'Not reported'}</dd></div>
        {d.connected && b && <div><dt>Power</dt><dd>{b.charging ? 'Cable plugged in, charging started' : 'On battery'}</dd></div>}
        {d.view_only && <div><dt>Support</dt><dd>Recognised, shown only: settings for this device are still being tested</dd></div>}
        <div><dt>Connection</dt><dd>{d.connected ? d.link : 'Asleep or out of range'}</dd></div>
        <div><dt>Firmware</dt><dd>{d.firmware ?? (d.connected ? 'Not reported' : 'Unknown')}</dd></div>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <button className="btn" onClick={() => invoke('reconnect')}><RefreshCw size={14} /> Reconnect</button>
    </Card>
  );
}

/** Keys the G915 can turn off itself (HID usages it accepts in 4522). */
const gameable = (k: Key) => (k.led >= 0x01 && k.led <= 0x62) || (k.led >= 0x68 && k.led <= 0x6f);
const GAME_DEFAULT = ['lwin', 'rwin', 'menu'];
function GameTab({ boot, st, profile, editProfile, three }: Ctx & { three: boolean }) {
  const keys = profile.game_keys ?? GAME_DEFAULT;
  const ok = (id: string) => boot.layout.some(k => k.id === id && gameable(k));
  const toggle = (id: string) => editProfile(p => {
    const cur = p.game_keys ?? GAME_DEFAULT;
    p.game_keys = cur.includes(id) ? cur.filter(x => x !== id) : cur.length >= 16 ? cur : [...cur, id];
  });
  const colors = useMemo(() => Object.fromEntries(boot.layout.map(k => [k.id, (keys.includes(k.id) ? [255, 30, 16] : gameable(k) ? [120, 120, 126] : [0, 0, 0]) as Rgb])), [boot.layout, keys]);
  return (
    <>
      <header className="gm-hero" aria-label="Game mode">
        <h2><span>Game</span><span>mode</span></h2>
        <div className="gm-play">
          <button className="btn" onClick={() => invoke('game_anim', { on: true }).catch(() => {})} title="Rev, launch and explode: plays on the keyboard"><Play size={14} /> Start animation</button>
          <button className="btn" onClick={() => invoke('game_anim', { on: false }).catch(() => {})} title="Chequered flag, smoke, lights back: plays on the keyboard"><Play size={14} /> Stop animation</button>
        </div>
        <div className="gm-meter" aria-label={`${keys.length} of 16 keys`}>{Array.from({ length: 16 }, (_, i) => <i key={i} className={i < keys.length ? 'on' : ''} />)}<b>{keys.length}<small>/16</small></b></div>
      </header>
      {three
        ? <StageSlot className="kbslot" shot="kb_full" view={KB.flat} keyColors={colors} onKey={bankOr((id, d) => { if (!d) toggle(id); })} usable={ok} />
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} colors={colors} filter={gameable} onKey={(k, d) => { if (!d) toggle(k.id); }} />}
      <div className="cols under">
        <Card title="Locked in game mode" icon={Joystick}>
          <div className="gamelist">{keys.length ? keys.map(k => <button key={k} className="btn on" title="Keep this key working" onClick={() => toggle(k)}>{keyName(k)} <X size={13} /></button>) : <span className="hint">No keys chosen yet.</span>}</div>
          <div className="inline gap"><span className="hint">In the {profile.name} profile.</span><button className="btn" onClick={() => editProfile(p => { p.game_keys = [...GAME_DEFAULT]; })}>Restore default</button></div>
        </Card>
        <Card title="How it works" icon={Gamepad2}>
          <p className="hint">Click keys on the board. The joystick button on the keyboard, next to Bluetooth, locks the red keys; press it again to free them. The keyboard does it itself, so it works in every game.</p>
          <dl className="facts bare gap">
            <div><dt>Red</dt><dd>Locked in game mode</dd></div>
            <div><dt>Grey</dt><dd>Click to lock</dd></div>
            <div><dt>Dark</dt><dd>The keyboard cannot lock these</dd></div>
          </dl>
        </Card>
      </div>
    </>
  );
}

function Rail<T extends string>({ value, items, onChange }: { value: T; items: [T, string, LucideIcon][]; onChange: (v: T) => void }) {
  return <nav className="rail" aria-label="Section">{items.map(([v, n, I]) => <button key={v} className={v === value ? 'on' : ''} aria-current={v === value ? 'page' : undefined} onClick={() => onChange(v)}><I size={17} />{n}</button>)}</nav>;
}

/** The name of what is lit now: a preset it matches, or what it is. */
function lookName(boot: Boot, cfg: Config, l: Lighting) {
  const hit = items(boot, cfg).find(i => same(i.look, l));
  if (hit) return hit.name;
  return l.mode === 'keys' ? 'Custom colours' : l.mode === 'effect' ? EFFECTS.find(e => e[0] === l.effect)?.[1] ?? 'Animation' : l.mode === 'onboard' ? 'Keyboard memory' : 'Off';
}

function LightTab({ boot, cfg, st, bank, edit, editBank, three, toPresets }: Ctx & { three: boolean; toPresets: () => void }) {
  const l = bank.lighting;
  const [brush, setBrush] = useState<Rgb>([0, 215, 255]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const undo = useRef<Record<string, Rgb>[]>([]);
  const [, bump] = useState(0);
  const set = (f: (l: Lighting) => void) => editBank(b => f(b.lighting));
  const remember = () => { undo.current = [...undo.current.slice(-30), l.keys]; bump(n => n + 1); };
  useEffect(() => { undo.current = []; setEditing(false); }, [st.bank, st.profile]);
  const apply = (ids: string[], color = brush) => set(x => { x.mode = 'keys'; ids.forEach(i => { x.keys[i] = color; }); });
  const fx = EFFECTS.find(e => e[0] === l.effect)!;
  const now = lookName(boot, cfg, l);
  const mine = cfg.presets.findIndex(p => p.name === name.trim());
  const start = (fresh: boolean) => {
    if (fresh) { remember(); set(x => { x.mode = 'keys'; x.keys = {}; x.overlay = null; }); setName(''); }
    else { if (l.mode === 'onboard' || l.mode === 'off') set(x => { x.mode = 'keys'; }); setName(['Custom colours', 'Keyboard memory', 'Off'].includes(now) ? '' : now); }
    setEditing(true);
  };
  const save = () => {
    const n = name.trim(); if (!n) return;
    edit(c => { const p = { name: n, keys: l.keys, lighting: { ...l, game: null } }; const i = c.presets.findIndex(x => x.name === n); if (i >= 0) c.presets[i] = p; else c.presets.unshift(p); });
    setEditing(false);
  };
  const paint = editing && l.mode === 'keys';
  return (
    <>
      {three
        ? <StageSlot className="kbslot kblight" shot="kb_light" view={KB.top} keyColors={paint ? l.keys : null} onKey={paint ? bankOr((id, drag) => { if (!drag) remember(); apply([id]); }) : bankOr(() => {})} usable={id => paint && boot.layout.some(k => k.id === id)}>
            {/* The device's facts sit on the pad, left of the keyboard. */}
            <div className="slot-card"><About d={st.keyboard} rows={[['Lighting frames', `${st.fps} per second`]]} /></div>
          </StageSlot>
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live colors={paint ? l.keys : undefined} onBank={b => invoke('set_bank', { bank: b })}
          onKey={paint ? (k, drag) => { if (!drag) remember(); apply([k.id]); } : undefined} />}
      <div className="cols under kbmain">
        {editing ? (
          <Card title={name.trim() ? `Editing ${name.trim()}` : 'New preset'} icon={Pencil}>
            <Segments wide label="Kind" value={l.mode === 'effect' ? 'effect' : 'keys'} onChange={m => set(x => { x.mode = m; })} options={[['keys', 'Colours'], ['effect', 'Animation']]} />
            {l.mode === 'keys' && (
              <>
                <div className="swatches"><input type="color" aria-label="Brush colour" value={hex(brush)} onChange={e => setBrush([1, 3, 5].map(i => parseInt(e.target.value.slice(i, i + 2), 16)) as Rgb)} />
                  {SWATCHES.map(s => <button key={hex(s)} aria-label={hex(s)} className={hex(s) === hex(brush) ? 'on' : ''} style={{ background: hex(s) }} onClick={() => setBrush(s)} />)}
                  <button className="btn" disabled={!undo.current.length} onClick={() => { const k = undo.current.pop(); if (k) set(x => { x.keys = k; }); bump(n => n + 1); }}><Undo2 size={14} /> Undo</button>
                </div>
                <p className="hint">Click or drag over the keys to paint, or fill a group.</p>
                <div className="chips">{GROUPS.map(([n, f]) => <button key={n} className="btn" onClick={() => { remember(); apply(boot.layout.filter(f).map(k => k.id)); }}>{n}</button>)}</div>
              </>
            )}
            {l.mode === 'effect' && (
              <>
                <Select label="Animation" value={l.effect} options={EFFECTS.map(e => [e[0], e[1]] as [string, string])} onChange={id => set(x => { const e = EFFECTS.find(e => e[0] === id)!; x.effect = id; x.a = e[3]; x.b = e[4]; })} />
                <Slider label="Speed" value={l.speed} min={1} max={100} onChange={v => set(x => { x.speed = v; })} />
                {fx[2] === 1 && <Color label={soleColour(l.effect) === 'b' ? 'Resting' : 'Colour'} value={l[soleColour(l.effect)]} onChange={v => set(x => { x[soleColour(l.effect)] = v; })} />}
                {fx[2] === 2 && <div className="inline"><Color label="Main" value={l.a} onChange={v => set(x => { x.a = v; })} /><Color label="Background" value={l.b} onChange={v => set(x => { x.b = v; })} /></div>}
              </>
            )}
            <Select label="On key press" value={l.overlay ?? ''} options={[['', 'Nothing'], ...LAYERS.map(id => [id, EFFECTS.find(e => e[0] === id)![1]] as [string, string])]} onChange={v => set(x => { x.overlay = v || null; })} />
            <form className="inline gap" onSubmit={e => { e.preventDefault(); save(); }}>
              <input aria-label="Preset name" placeholder="Name this preset" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
              <button className="btn primary" disabled={!name.trim()}><Check size={14} /> {mine >= 0 ? 'Save' : 'Save as new'}</button>
              <button type="button" className="btn" onClick={() => setEditing(false)}>Done</button>
            </form>
          </Card>
        ) : (
          <Card title="Lighting" icon={Lightbulb}>
            <div className="nowlook"><span><small>Now on M{st.bank + 1}</small><b>{now}</b></span>
              <button className="btn" onClick={() => start(false)}><Pencil size={14} /> Edit current preset</button>
              <button className="btn" onClick={() => start(true)}><Plus size={14} /> New preset</button>
            </div>
            <Segments wide label="Lighting source" value={l.mode} onChange={m => set(x => { x.mode = m; })} options={[['keys', 'Colours'], ['effect', 'Animation'], ['onboard', 'Keyboard'], ['off', 'Off']]} />
            {l.mode === 'onboard' && <p className="hint">The keyboard plays what is stored inside it. See On the keyboard.</p>}
            <Slider label="Brightness" unit="%" value={cfg.brightness} min={1} max={100} onChange={v => edit(x => { x.brightness = v; })} />
            <button className="link" onClick={toPresets}>Browse presets <ChevronRight size={14} /></button>
          </Card>
        )}
        <div className="stack">
          <Card title="Lights when idle" icon={Moon}>
            <Select label="Dim after" value={String(cfg.sleep.dim_secs)} options={times(cfg.sleep.dim_secs)} onChange={v => edit(c => { c.sleep.dim_secs = +v; })} />
            <Slider label="Dim to" unit="%" min={5} max={90} value={cfg.sleep.dim_level} onChange={v => edit(c => { c.sleep.dim_level = v; })} />
            <Select label="Off after" value={String(cfg.sleep.off_secs)} options={times(cfg.sleep.off_secs)} onChange={v => edit(c => { c.sleep.off_secs = +v; })} />
            <Select label="Going off" value={cfg.sleep.off_anim} options={[['crt', 'Old TV'], ['fade', 'Fade']]} onChange={v => edit(c => { c.sleep.off_anim = v; })} />
            <button className="btn" disabled={!st.keyboard.connected} onClick={() => invoke('preview_off')}>Preview off and wake</button>
          </Card>
          {!three && <About d={st.keyboard} rows={[['Lighting frames', `${st.fps} per second`]]} />}
        </div>
      </div>
    </>
  );
}

function PresetsTab({ boot, cfg, bank, edit, editBank, fail, three }: Ctx & { three: boolean }) {
  const l = bank.lighting;
  return (
    <>
      {three ? <StageSlot className="kbslot" shot="kb_full" view={KB.top} /> : <Keyboard layout={boot.layout} bank={0} pressed={[]} live />}
      <Gallery boot={boot} cfg={cfg} current={l} edit={edit} fail={fail} onApply={v => editBank(b => applyLook(b.lighting, v))} />
    </>
  );
}

function GTab({ boot, cfg, st, bank, editBank, intent, three }: Ctx & { three: boolean }) {
  const [g, setG] = useState(intent?.g ?? 0);
  useEffect(() => { const p = st.pressed.find(x => /^g\d$/.test(x)); if (p) setG(+p[1] - 1); }, [st.pressed]);
  const marks = useMemo(() => Object.fromEntries(bank.gkeys.map((a, i) => ['g' + (i + 1), a])), [bank.gkeys]);
  return (
    <>
      {three
        ? <StageSlot className="kbslot" shot="kb_g" view={KB.g} selected={'g' + (g + 1)} onPick={id => setG(+id[1] - 1)} onKey={bankOr(id => setG(+id[1] - 1))} usable={id => /^g\d$/.test(id) || /^m[123]$/.test(id)} marked={['g' + (g + 1)]}
          spots={bank.gkeys.map((a, i) => ({ id: 'g' + (i + 1), key: 'g' + (i + 1), side: 'l' as const, title: 'G' + (i + 1), lines: [a.type === 'default' ? 'Nothing' : describe(a, cfg.profiles)] }))} />
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live selected={['g' + (g + 1)]} marks={marks} filter={k => k.group === 'g'} onKey={k => setG(+k.id[1] - 1)} onBank={b => invoke('set_bank', { bank: b })} />}
      <div className="cols under">
        <Card title={`M${st.bank + 1} assignments`} icon={Gamepad2}>
          <div className="list">{bank.gkeys.map((a, i) => <button key={i} className={i === g ? 'on' : ''} aria-pressed={i === g} onClick={() => setG(i)}><b>G{i + 1}</b><span>{a.type === 'default' ? 'Nothing' : describe(a, cfg.profiles)}</span></button>)}</div>
          <p className="hint">Press a G-key to select it. To record from the keyboard: press MR, then a G-key, type, then MR again.</p>
        </Card>
        <Card title={`G${g + 1}`}><ActionEditor key={`${st.profile}${st.bank}${g}`} kind="gkey" boot={boot} profiles={cfg.profiles} value={bank.gkeys[g]} onChange={a => editBank(b => { b.gkeys[g] = a; })} /></Card>
      </div>
    </>
  );
}

const HWKEYS = ['lwin', 'rwin', 'menu', 'caps', 'ins', 'numlk', 'scrlk'];
function RemapTab({ boot, cfg, st, bank, profile, editBank, editProfile, three }: Ctx & { three: boolean }) {
  const [sel, setSel] = useState('caps');
  const list = Object.entries(bank.remaps).filter(([, a]) => a.type !== 'default');
  // Every key lit white, so the whole board reads at a glance; remapped keys get a cool tint.
  const white = useMemo(() => Object.fromEntries(boot.layout.map(k => [k.id, (bank.remaps[k.id] && bank.remaps[k.id].type !== 'default' ? [120, 200, 255] : [255, 255, 255]) as Rgb])), [boot.layout, bank.remaps]);
  return (
    <>
      {three
        ? <StageSlot className="kbslot" shot="kb_remap" view={KB.flat} keyColors={white} onKey={bankOr((id, d) => { if (!d) setSel(id); })} usable={id => boot.layout.some(k => k.id === id && k.scan !== 0) || /^m[123]$/.test(id)} marked={[sel]} />
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live selected={[sel]} marks={bank.remaps} filter={k => k.scan !== 0} onKey={(k, d) => { if (!d) setSel(k.id); }} onBank={b => invoke('set_bank', { bank: b })} />}
      <div className="cols under">
        <Card title={`${keyName(sel)} on M${st.bank + 1}`} icon={Repeat2}>
          <ActionEditor key={`${st.profile}${st.bank}${sel}`} kind="key" boot={boot} profiles={cfg.profiles} value={bank.remaps[sel] ?? { type: 'default' }} onChange={a => editBank(b => { if (a.type === 'default') delete b.remaps[sel]; else b.remaps[sel] = a; })} />
          <p className="hint gap">Remaps apply to every keyboard on this PC. They do not work in the Better G-Hub window or in windows running as administrator.</p>
        </Card>
        <div className="stack"><Card title="Remapped keys">
          {list.length ? <div className="list">{list.map(([k, a]) => <button key={k} className={k === sel ? 'on' : ''} onClick={() => setSel(k)}><b>{keyName(k)}</b><span>{describe(a, cfg.profiles)}</span></button>)}</div> : <p className="hint">Nothing remapped on M{st.bank + 1}. Pick a key above and choose what it should do.</p>}
          </Card><Card title="Ignored keys">
          <p className="hint">These do nothing while the {profile.name} profile is active. Useful in games. They still work in the Better G-Hub window and in windows running as administrator.</p>
          <div className="chips">{HWKEYS.map(k => { const on = profile.disabled_keys.includes(k); return <button key={k} className={'btn' + (on ? ' on' : '')} aria-pressed={on} onClick={() => editProfile(p => { p.disabled_keys = on ? p.disabled_keys.filter(x => x !== k) : [...p.disabled_keys, k]; })}>{keyName(k)}</button>; })}</div>
        </Card></div>
      </div>
    </>
  );
}

/** What the keyboard can store for a look: one colour, breathing, colour cycle or off. No per-key map. */
function toStored(l: Lighting): { effect: number; color: Rgb; period_ms: number; what: string } {
  const period = Math.round(20000 - (l.speed / 100) * 18000);
  if (l.mode === 'off') return { effect: 0, color: [0, 0, 0], period_ms: 3000, what: 'Off' };
  if (l.mode === 'effect' && l.effect === 'breathing') return { effect: 10, color: l.a, period_ms: period, what: 'Breathing' };
  if (l.mode === 'effect' && (l.effect === 'cycle' || l.effect === 'wave' || l.effect === 'aurora')) return { effect: 3, color: l.a, period_ms: period, what: 'Colour cycle' };
  if (l.mode === 'keys') {
    // The colour most keys have.
    const n = new Map<string, [Rgb, number]>();
    Object.values(l.keys).forEach(c => { if (Math.max(...c) < 8) return; const k = hex(c); n.set(k, [c, (n.get(k)?.[1] ?? 0) + 1]); });
    const top = [...n.values()].sort((a, b) => b[1] - a[1])[0];
    return { effect: 1, color: top ? top[0] : [255, 255, 255], period_ms: 3000, what: n.size > 1 ? 'One colour (the main one)' : 'One colour' };
  }
  return { effect: 1, color: l.a, period_ms: 3000, what: 'One colour (the main one)' };
}

/** A picture of what a slot plays, animated like the keyboard does it. */
function StoredThumb({ light, layout }: { light: BoardLight; layout: Key[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, g = el.getContext('2d')!, S = 13;
    let raf = 0;
    const draw = (t: number) => {
      const e = light.effect, p = Math.max(500, light.period_ms || 3000), ph = (t % p) / p;
      let c: Rgb = light.color;
      // Colour cycle, and any stored animation the app has no picture for (wave...), shown as a sweep.
      const sweep = e !== 0 && e !== 1 && e !== 10 && e !== 12;
      if (e === 0) c = [0, 0, 0];
      if (e === 10) { const k = 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(ph * Math.PI * 2)); c = c.map(v => Math.round(v * k)) as Rgb; }
      g.clearRect(0, 0, el.width, el.height);
      layout.forEach(k => {
        let col = c;
        if (sweep) { const h = (ph + k.x / 60) % 1; const q = (n: number) => Math.round(255 * Math.max(0, Math.min(1, Math.abs(((h * 6 + n) % 6) - 3) - 1))); col = [q(0), q(4), q(2)]; }
        if (e === 12) { const v = 52 + ((k.x * 7 + k.y * 13) % 5) * 14; col = [v, v, v + 6]; }
        const x = (k.x + 0.2) * S, y = (k.y + 0.35) * S, w = k.w * S, h = k.h * S;
        g.fillStyle = `rgb(${Math.max(col[0], 22)},${Math.max(col[1], 22)},${Math.max(col[2], 22)})`;
        g.beginPath(); g.roundRect(x + 0.9, y + 0.9, w - 1.8, h - 1.8, 2.4); g.fill();
      });
      if (sweep || e === 10) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [light, layout]);
  return <canvas ref={ref} width={319} height={104} aria-hidden />;
}

const STORED: [string, string][] = [['12', 'Custom map already stored'], ['1', 'One colour'], ['10', 'Breathing'], ['3', 'Colour cycle'], ['0', 'Off']];
function MemoryTab({ boot, cfg, st, bank, fail }: Ctx & { three: boolean }) {
  const [m, setM] = useState<Memory | null>(null);
  const [slot, setSlot] = useState(0);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [keys, setKeys] = useState<(string[] | null)[]>([null, null, null, null, null]);
  const [fx, setFx] = useState(''); const [color, setColor] = useState<Rgb>([0, 215, 255]); const [period, setPeriod] = useState(3000);
  const [look, setLook] = useState('now');
  const run = async (what: string, f: () => Promise<string | void>) => { setBusy(what); setMsg(''); try { const r = await f(); if (r) setMsg(r); setM(await invoke<Memory>('onboard_read')); } catch (e) { fail(e); } setBusy(''); };
  useEffect(() => { if (st.keyboard.connected) run('Reading the keyboard…', async () => {}); else setM(null); }, [st.keyboard.connected]);
  useEffect(() => { setKeys([null, null, null, null, null]); setFx(''); }, [slot]);
  if (!st.keyboard.connected) return <p className="hint">Connect the keyboard to see what it has stored.</p>;
  if (!m) return <p className="hint" aria-busy="true">{busy || 'The memory could not be read.'}</p>;
  const s = m.slots[slot];
  const dirty = fx !== '' || keys.some(k => k !== null);
  const write = (edit: Record<string, unknown>) => run('Writing…', async () => {
    const b = await invoke<string>('onboard_write', { slot, edit });
    setKeys([null, null, null, null, null]); setFx('');
    return `Slot ${slot + 1} written and read back correctly. Backup: ${b}`;
  });
  const writeEdits = () => {
    const edit: Record<string, unknown> = {};
    if (keys.some(k => k !== null)) edit.gkeys = s.gkeys.map((g, i) => (keys[i] === null ? g : toUsage(keys[i]!, boot.layout)));
    if (fx !== '') Object.assign(edit, { effect: +fx, color, period_ms: period });
    return write(edit);
  };
  // What the app already has, in the form the keyboard can hold.
  const sendG = bank.gkeys.map((a, i) => { const u = a.type === 'keys' ? toUsage(a.keys, boot.layout) : null; return u && u.usage ? { u, name: describe(a, cfg.profiles) } : { u: s.gkeys[i], name: null as string | null, why: a.type === 'default' ? 'free' : describe(a, cfg.profiles) }; });
  const looks: [string, string, Lighting][] = [['now', `Now on M${st.bank + 1}`, bank.lighting], ...cfg.presets.filter(p => p.lighting).map((p, i): [string, string, Lighting] => ['p' + i, p.name, p.lighting!])];
  const pick = looks.find(x => x[0] === look) ?? looks[0];
  const stored = toStored(pick[2]);
  return (
    <>
      <div className="slots" role="radiogroup" aria-label="Slot">
        {m.slots.map((x, i) => (
          <button key={i} role="radio" aria-checked={i === slot} className={'slotcard' + (i === slot ? ' on' : '')} onClick={() => setSlot(i)}>
            <StoredThumb light={x.light} layout={boot.layout} />
            <span><b>Slot {i + 1}{m.active === i ? ' · selected' : ''}</b><small>{x.light.effect === 12 ? 'Custom map (the keyboard does not let it be read)' : x.light.name}{x.valid ? '' : ', checksum wrong'}</small></span>
          </button>
        ))}
      </div>
      <div className="cols under">
        <div className="stack">
          <Card title={`Send to slot ${slot + 1}`} icon={Upload}>
            <h3>G-keys of M{st.bank + 1}</h3>
            <dl className="sendg">{sendG.map((g, i) => <div key={i}><dt>G{i + 1}</dt><dd>{g.name ?? <span className="hint">{'why' in g ? (g.why === 'free' ? 'Free in the app, keeps ' + usageName(s.gkeys[i], boot.layout) : `${g.why}: needs the app, keeps ${usageName(s.gkeys[i], boot.layout)}`) : ''}</span>}</dd></div>)}</dl>
            <Confirm className="btn primary" disabled={!!busy || !s.valid || !sendG.some(g => g.name)} ask={`Write these G-keys to slot ${slot + 1}? A backup is made first.`} onYes={() => write({ gkeys: sendG.map(g => g.u) })}><Upload size={14} /> Send G-keys</Confirm>
            <h3 className="gap">Lighting</h3>
            <Select label="Look" value={look} onChange={setLook} options={looks.map(x => [x[0], x[1]] as [string, string])} />
            <p className="hint">Stored as: {stored.what}{stored.effect ? `, ${hex(stored.color)}` : ''}. The keyboard holds one colour, breathing or a colour cycle, not a map per key.</p>
            <Confirm className="btn primary" disabled={!!busy || !s.valid} ask={`Write this lighting to slot ${slot + 1}? A backup is made first.`} onYes={() => write({ effect: stored.effect, color: stored.color, period_ms: stored.period_ms })}><Upload size={14} /> Send lighting</Confirm>
            {(busy || msg) && <p className="hint" role="status">{busy || msg}</p>}
          </Card>
          <Card title="Who is in charge" icon={Cpu}>
            <Toggle label="Leave the devices alone" hint="Both run from their own memory until you take control back" value={st.hands_off} onChange={on => invoke('set_hands_off', { on })} />
            <button className="btn" disabled={!!busy || m.active === slot} onClick={() => run('Selecting…', () => invoke('onboard_select', { slot }))}>Select slot {slot + 1}</button>
          </Card>
        </div>
        <div className="stack">
          <Card title="Edit by hand" icon={Gamepad2}>
            {s.gkeys.map((g, i) => (
              <div className="sub line" key={i}><b>G{i + 1}: {keys[i] === null ? usageName(g, boot.layout) : usageName(toUsage(keys[i]!, boot.layout), boot.layout) + ' (not written yet)'}</b>
                {keys[i] === null ? <button className="btn" onClick={() => setKeys(k => k.map((x, j) => (j === i ? [] : x)))}>Change</button> : <KeyCapture keys={keys[i]!} extra={[]} onChange={v => setKeys(k => k.map((x, j) => (j === i ? v : x)))} />}</div>
            ))}
            <Select label="Stored lighting" value={fx} onChange={setFx} options={[['', `Keep: ${s.light.name}`], ...STORED]} />
            {(fx === '1' || fx === '10') && <Color label="Colour" value={color} onChange={setColor} />}
            {(fx === '10' || fx === '3') && <Slider label="Cycle length" unit=" ms" min={500} max={20000} step={100} value={period} onChange={setPeriod} />}
            <Confirm className="btn primary" disabled={!dirty || !!busy || !s.valid} ask={`Overwrite slot ${slot + 1}? A backup is made first.`} onYes={writeEdits}>Write to keyboard</Confirm>
          </Card>
          <Card title="Backups" icon={Copy}>
            <button className="btn" disabled={!!busy} onClick={() => run('Reading everything twice…', async () => 'Saved ' + await invoke<string>('onboard_backup'))}>Back up now</button>
            <div className="list plain">{m.backups.map(b => <div key={b}><span>{b}</span><Confirm disabled={!!busy} ask="Overwrite all three slots?" onYes={() => run('Restoring…', async () => { await invoke('onboard_restore', { name: b }); return 'Restored.'; })}>Restore</Confirm></div>)}</div>
          </Card>
        </div>
      </div>
    </>
  );
}

type Dir = 'up' | 'down' | 'left' | 'right' | 'tap';
/** The order the mouse nudges in on screen (matches Stage3D's nudge). */
const NUDGE: Dir[] = ['up', 'right', 'down', 'left'];

/** Gesture help over the top-down mouse: four directions and a press in the middle. */
function GesturePad({ a, dir, onDir, profiles }: { a: Extract<Action, { type: 'gesture' }>; dir: Dir; onDir: (d: Dir) => void; profiles: Profile[] }) {
  const [live, setLive] = useState<Dir>('up');
  useEffect(() => { const t = setInterval(() => setLive(NUDGE[Math.floor(performance.now() / 900) % 4]), 100); return () => clearInterval(t); }, []);
  const box = (d: Dir, n: string) => (
    <button key={d} className={'gbox ' + d + (d === dir ? ' on' : '') + (d === live ? ' live' : '')} aria-pressed={d === dir} onClick={() => onDir(d)}>
      <small>{n}</small><b>{describe(a[d], profiles)}</b>
    </button>
  );
  return (
    <div className="gpad">
      {(['up', 'right', 'down', 'left'] as const).map(d => <i key={d} className={'garrow ' + d + (d === live ? ' live' : '')} aria-hidden />)}
      {box('up', 'Hold and move up')}{box('right', 'Hold and move right')}{box('down', 'Hold and move down')}{box('left', 'Hold and move left')}{box('tap', 'Press')}
    </div>
  );
}

// Mouse camera: the whole mouse from the front, a little to the thumb side, as in Blender.
const M_MAIN: View = { target: [-0.002, 0.024, -0.008], az: 36, el: 38, dist: 0.31 };
/** Point and scroll: close up from the thumb (left) side, a little from above; the back runs off the right edge. */
const M_FRONT: View = { target: [0.0, 0.021, 0.024], az: 82, el: 24, dist: 0.215 };
const M_TOP: View = { target: [0.002, 0.02, 0.0], az: 180, el: 89, dist: 0.52 };
/** Callouts sit on the side they are on the mouse: thumb side right, top buttons left. */
const SIDE: Record<string, 'l' | 'r'> = { middle: 'l', shift: 'l', thumb: 'r', forward: 'r', back: 'r', gesture: 'r', wheel: 'l', pointer: 'l' };

function MousePage({ boot, cfg, st, profile, edit, editProfile, intent }: Ctx) {
  const [tab, setTab] = useState<'buttons' | 'pointer'>(intent?.tab === 'pointer' ? 'pointer' : 'buttons');
  const [sel, setSel] = useState<string | null>(null);
  const [dir, setDir] = useState<Dir>('up');
  const has3d = !!useModels().mouse;
  const m = profile.mouse;
  const set = (f: (m: MouseCfg) => void) => editProfile(p => f(p.mouse));
  useEffect(() => { setSel(null); }, [tab]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSel(null); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { const p = st.pressed.find(x => PARTS[x] && x !== 'thumb'); if (p && tab === 'buttons') setSel(p); }, [st.pressed]);
  const thumb = (
    <>
      <Select label="Turning it" value={m.thumb} options={THUMB} onChange={v => set(x => { x.thumb = v; })} />
      {m.thumb === 'custom' && <><div className="sub"><b>Turn left</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_left} onChange={a => set(x => { x.thumb_left = a; })} /></div><div className="sub"><b>Turn right</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_right} onChange={a => set(x => { x.thumb_right = a; })} /></div></>}
      {m.thumb !== 'native' && <Slider label="Speed" unit="x" min={0.2} max={5} step={0.1} value={m.thumb_speed} onChange={v => set(x => { x.thumb_speed = v; })} />}
      <Toggle label="Reverse direction" value={m.thumb_invert} onChange={v => set(x => { x.thumb_invert = v; })} />
    </>
  );
  const wheel = (
    <>
      <Segments wide label="Wheel mode" value={m.ratchet ? 'r' : 'f'} options={[['r', 'Ratchet'], ['f', 'Free spin']]} onChange={v => set(x => { x.ratchet = v === 'r'; })} />
      <Toggle label="SmartShift" hint="Releases the ratchet on a fast spin" value={m.smartshift} disabled={!m.ratchet} onChange={v => set(x => { x.smartshift = v; })} />
      <Slider label="SmartShift force" min={1} max={100} value={Math.min(100, m.threshold)} disabled={!m.smartshift || !m.ratchet} onChange={v => set(x => { x.threshold = v; })} />
      <Toggle label="Reverse main wheel" value={m.wheel_invert} onChange={v => set(x => { x.wheel_invert = v; })} />
    </>
  );
  const pointer = <DpiSlider label="Pointer speed" value={m.dpi} range={st.dpi_range} onChange={v => set(x => { x.dpi = v; })} />;
  const rail = <Rail value={tab} onChange={setTab} items={[['buttons', 'Buttons', MousePointerClick], ['pointer', 'Point and scroll', Gauge]]} />;
  const settings = (
    <>
      <Card title="Look" icon={Palette}>
        {FINISHES[mouseModelOf(st.mouse.name)].length > 0 && (() => {
          const list = FINISHES[mouseModelOf(st.mouse.name)], name = (c?: string | null) => list.find(f => f[0] === (c === 'graphite' ? 'graphite' : list[0][0]))?.[1];
          const value = !cfg.mouse_color || cfg.mouse_color === 'auto' ? 'auto' : cfg.mouse_color === 'graphite' ? 'graphite' : list[0][0];
          return <Segments wide label="Mouse colour" value={value} options={[['auto', st.mouse_color ? `Auto (${name(st.mouse_color)})` : 'Auto'], ...list]} onChange={v => edit(c => { c.mouse_color = v as Config['mouse_color']; })} />;
        })()}
        <p className="hint">Auto uses the colour the mouse reports about itself.</p>
      </Card>
      <About d={st.mouse} rows={[['Pointer range', `${st.dpi_range[0]} to ${st.dpi_range[1]} DPI, every ${st.dpi_range[2]}`]]} />
    </>
  );
  const editor = (id: string) => id === 'thumb' ? thumb : (
    <ActionEditor key={st.profile + id} kind={id === 'gesture' ? 'gesture' : 'button'} boot={boot} profiles={cfg.profiles} value={m.buttons[id] ?? { type: 'default' }} onChange={a => set(x => { x.buttons[id] = a; })} dir={dir} onDir={setDir} />
  );
  const sections = (
    <div className="stack">
      <Card title="Pointer" icon={Gauge}>{pointer}</Card>
      <Card title="Scroll wheel" icon={MousePointerClick}>{wheel}</Card>
      <Card title="Thumb wheel" icon={Repeat2}>{thumb}</Card>
    </div>
  );
  if (has3d) {
    const ids = tab === 'buttons' ? ['middle', 'shift', 'gesture', 'back', 'forward', 'thumb'] : ['wheel', 'thumb', 'pointer'];
    const lines: Record<string, string[]> = tab === 'buttons'
      ? Object.fromEntries(ids.map(id => [id, [id === 'thumb' ? thumbName(m.thumb) : describe(m.buttons[id] ?? { type: 'default' }, cfg.profiles)]]))
      : { wheel: [m.ratchet ? (m.smartshift ? `SmartShift, force ${Math.min(100, m.threshold)}` : 'Ratchet') : 'Free spin'], thumb: [thumbName(m.thumb)], pointer: [`${m.dpi} DPI`] };
    const titles: Record<string, string> = { wheel: 'Scroll wheel', thumb: 'Thumb wheel', pointer: 'Pointer speed' };
    const g = m.buttons.gesture;
    const gesturing = tab === 'buttons' && sel === 'gesture' && g?.type === 'gesture';
    const spots: Spot[] = gesturing ? [] : ids.map(id => ({ id, at: ANCHORS[id], side: tab === 'pointer' ? 'l' : SIDE[id], title: tab === 'pointer' ? titles[id] : PARTS[id].name, lines: lines[id] }));
    const view = gesturing ? M_TOP : tab === 'pointer' ? M_FRONT : M_MAIN;
    return (
      <div className="detail">
        {rail}
        <div className="bench studio">
          <div className="stage3d">
            <StageSlot shot={gesturing ? 'mouse_top' : tab === 'pointer' ? 'mouse_front' : 'mouse_main'} view={mouseView(view)} spots={spots} selected={sel ?? undefined} onPick={id => setSel(id === sel ? null : id)} nudge={gesturing} />
            {gesturing && g?.type === 'gesture' && <GesturePad a={g} dir={dir} onDir={setDir} profiles={cfg.profiles} />}
            {sel && <button className="btn overview" onClick={() => setSel(null)}><ArrowLeft size={14} /> All {tab === 'buttons' ? 'buttons' : 'settings'}</button>}
          </div>
          <section className="scroll inspect">
            {tab === 'pointer' ? sections : sel ? <>
              <h2>{PARTS[sel].name}</h2>
              <p className="hint">{sel === 'gesture' && g?.type === 'gesture' ? 'Hold the thumb button, move the mouse, let go. Pick a box on the left.' : PARTS[sel].hint}</p>
              {editor(sel)}
            </> : <div className="stack">
              <PartList items={spots} onPick={setSel} title="Buttons" hint="Pick a button on the mouse or in this list." />
              {settings}
            </div>}
          </section>
        </div>
      </div>
    );
  }
  const pick = sel ?? 'gesture';
  return (
    <div className="detail">
      {rail}
      {tab === 'buttons' ? (
        <div className="bench">
          <div className="scroll stage"><Mouse buttons={m.buttons} thumb={thumbName(m.thumb)} selected={pick} pressed={st.pressed} profiles={cfg.profiles} onPick={setSel} /></div>
          <section className="scroll inspect">
            <h2>{PARTS[pick].name}</h2>
            <p className="hint">{PARTS[pick].hint}</p>
            {editor(pick)}
            <div className="stack gap">{settings}</div>
          </section>
        </div>
      ) : <div className="scroll"><div className="page cols">{sections}</div></div>}
    </div>
  );
}

function PartList({ items, onPick, title, hint }: { items: Spot[]; onPick: (id: string) => void; title: string; hint: string }) {
  return (
    <>
      <h2>{title}</h2>
      <p className="hint">{hint}</p>
      <div className="partlist">{items.map(s => <button key={s.id} onClick={() => onPick(s.id)}><span><b>{s.title}</b>{s.lines.map((l, i) => <small key={i}>{l}</small>)}</span><ChevronRight size={16} /></button>)}</div>
    </>
  );
}

function ProfilesPage({ cfg, st, edit, fail }: Ctx) {
  const [id, setId] = useState(st.profile);
  const [open, setOpen] = useState<string[]>([]);
  const i = Math.max(0, cfg.profiles.findIndex(p => p.id === id));
  const p = cfg.profiles[i];
  const load = () => invoke<string[]>('window_exes').then(setOpen).catch(() => {});
  useEffect(() => { load(); }, []);
  const add = (from: Profile) => { const n = structuredClone(from); n.id = 'p' + Date.now().toString(36); n.name = from.name + ' copy'; n.apps = []; edit(c => { c.profiles.push(n); }); setId(n.id); };
  const [manual, setManual] = useState('');
  const link = (exe: string) => { const e = exe.trim().toLowerCase(); if (e) edit(c => { c.profiles.forEach(q => { q.apps = q.apps.filter(a => a.toLowerCase() !== e); }); c.profiles[i].apps.push(e); }); };
  return (
    <div className="scroll"><div className="page cols">
      <Card title="Profiles" icon={Layers} note={`${cfg.profiles.length}`}>
        <div className="list">{cfg.profiles.map(q => <button key={q.id} className={q.id === p.id ? 'on' : ''} aria-pressed={q.id === p.id} onClick={() => setId(q.id)}><b>{q.name}</b><span>{q === cfg.profiles[0] ? 'Everywhere else' : q.apps.join(', ') || 'No apps yet'}{q.id === st.profile ? ' (active)' : ''}</span></button>)}</div>
        <div className="inline gap"><button className="btn" onClick={() => add(p)}><Plus size={14} /> New profile from {p.name}</button>
          {!cfg.profiles.some(q => q.id === 'eve') && <button className="btn" onClick={() => invoke('add_eve_profile').catch(fail)}><Plus size={14} /> EVE Online profile</button>}</div>
        <Toggle label="Follow the app in front" hint="Switches to a profile when one of its apps is focused" value={cfg.auto_switch} onChange={v => edit(c => { c.auto_switch = v; })} />
      </Card>
      <Card title={p.name}>
        <label className="field"><b>Name</b><input value={p.name} onChange={e => edit(c => { c.profiles[i].name = e.target.value; })} /></label>
        {i === 0 ? <p className="hint">This profile is used whenever no other profile matches.</p> : (
          <>
            <h3>Apps</h3>
            {p.apps.length === 0 && <p className="hint">Add an app and this profile turns on when it comes to the front.</p>}
            <div className="chips">{p.apps.map(a => <button key={a} className="btn on" title="Remove" onClick={() => edit(c => { c.profiles[i].apps = c.profiles[i].apps.filter(x => x !== a); })}>{a} <Trash2 size={13} /></button>)}</div>
            <form className="inline gap" onSubmit={e => { e.preventDefault(); link(manual); setManual(''); }}><input aria-label="Program file" placeholder="game.exe" value={manual} onChange={e => setManual(e.target.value)} /><button className="btn" disabled={!manual.trim()}>Add</button></form>
            <div className="inline gap"><b className="lbl">Open now</b><button className="icon" aria-label="Refresh list" onClick={load}><RefreshCw size={14} /></button></div>
            <div className="chips">{open.filter(o => !p.apps.includes(o)).map(o => <button key={o} className="btn" onClick={() => link(o)}><Plus size={13} /> {o}</button>)}</div>
            <div className="inline gap"><button className="btn" onClick={() => add(p)}><Copy size={14} /> Duplicate</button><Confirm className="btn" ask={`Delete ${p.name}?`} onYes={() => { edit(c => { c.profiles.splice(i, 1); }); setId(cfg.profiles[0].id); }}><Trash2 size={14} /> Delete</Confirm></div>
          </>
        )}
      </Card>
    </div></div>
  );
}

const DIM: [string, string][] = [['0', 'Never'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['1800', '30 minutes']];
const times = (v: number): [string, string][] => (DIM.some(d => d[0] === String(v)) ? DIM : [...DIM, [String(v), `${v} seconds`]]);
function SettingsPage({ boot, cfg, st, edit, fail }: Ctx) {
  const [auto, setAuto] = useState(boot.autostart);
  const [logs, setLogs] = useState<string[]>([]);
  useEffect(() => { const t = () => invoke<string[]>('logs').then(l => setLogs([...l].reverse())).catch(() => {}); t(); const i = setInterval(t, 1500); return () => clearInterval(i); }, []);
  return (
    <div className="scroll"><div className="page cols">
      <div className="stack"><Card title="Appearance" icon={Palette}>
        <Segments wide label="Theme" value={cfg.theme} options={[['light', 'Light'], ['dark', 'Dark']]} onChange={v => edit(c => { c.theme = v; })} />
        <p className="hint">Each device has its own settings on its page: idle lights under G915, the mouse colour under MX Master 3.</p>
        </Card><Card title="App" icon={Power}>
        <Toggle label="Start with Windows" hint="In the tray" value={auto} onChange={v => invoke('set_autostart', { on: v }).then(() => setAuto(v)).catch(fail)} />
        <Toggle label="Always start in the tray" value={cfg.start_hidden} onChange={v => edit(c => { c.start_hidden = v; })} />
        <div className="inline gap"><button className="btn" onClick={() => invoke('open_folder').catch(fail)}><FolderOpen size={14} /> Settings folder</button><button className="btn" onClick={() => invoke('reconnect')}><RefreshCw size={14} /> Reconnect devices</button><button className="btn" onClick={() => invoke('quit')}><Power size={14} /> Quit</button></div>
        <p className="hint gap">Closing the window keeps everything running in the tray. Quitting hands the devices back to their own memory.</p>
      </Card></div>
      <div className="stack"><Card title="Integrations" icon={Zap}>
        <p className="hint">An integration that is on gets a switch on Home, under the keyboard.</p>
        {INTEGRATIONS.map(i => <Toggle key={i.id} label={i.name} hint={i.hint} value={(cfg.integrations ?? ['eve']).includes(i.id)} onChange={v => edit(c => { const l = c.integrations ?? ['eve']; c.integrations = v ? [...l.filter(x => x !== i.id), i.id] : l.filter(x => x !== i.id); })} />)}
        <button className="btn" onClick={() => invoke('eve_demo').catch(fail)}><Play size={14} /> Show the EVE events on the keyboard</button>
      </Card>
      <Card title="Activity" icon={Radio}><pre className="log" tabIndex={0}>{logs.join('\n') || 'Nothing yet.'}</pre></Card></div>
    </div></div>
  );
}
