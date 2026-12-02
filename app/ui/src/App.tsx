import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Bluetooth, Cable, ChevronRight, Copy, Cpu, FolderOpen, Gamepad2, Gauge, Joystick, Keyboard as KbIcon, Layers, Lightbulb, Moon, MousePointerClick, Palette, Play, Plus, Power, Radio, RefreshCw, Repeat2, Settings as Cog, Trash2, Undo2, Unplug, Zap, type LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { describe, hex, invoke, keyName, listen, setExtra, toUsage, usageName, type Action, type AppState, type Bank, type Boot, type Config, type Device, type Key, type Lighting, type Memory, type MouseCfg, type Profile, type Rgb } from './api';
import { ActionEditor, Card, DpiSlider, mouseDpi, Color, Confirm, KeyCapture, Segments, Select, Slider, Toggle } from './controls';
import { Keyboard } from './Keyboard';
import { applyLook, EFFECTS, Gallery, items, LAYERS, soleColour } from './Gallery';
import { Mouse, PARTS } from './Mouse';
import { kbPoint, mouseView, Stage3D, StageSlot, useModels, type MouseColor, type Spot, type V3, type View } from './Stage3D';
import { ANCHORS, OVERVIEW, TOPVIEW, closeView } from './MouseStage';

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
  return <span className={'batt' + (b.percent <= 20 && !b.charging ? ' low' : '')} title={b.charging && b.percent === 0 ? 'Charging' : b.detail} aria-label={b.charging && b.percent === 0 ? 'Charging' : undefined}><I size={17} />{b.charging && b.percent === 0 ? '' : b.percent + '%'}</span>;
}

export default function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [st, setSt] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>('home');
  const intent = useRef<Intent | undefined>();
  const go = useCallback((p: Page, i?: Intent) => { intent.current = i; setPage(p); }, []);
  const models = useModels();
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
  const titles: Record<Page, string> = { home: 'Devices', keyboard: 'G915', mouse: 'MX Master 3', profiles: 'Profiles', settings: 'Settings' };
  const dev = page === 'keyboard' ? st.keyboard : page === 'mouse' ? st.mouse : null;
  const online = +st.keyboard.connected + +st.mouse.connected;
  return (
    <div className="app">
      <header className="bar">
        <div className="title">
          {page !== 'home' && <button className="icon box" aria-label="Back to devices" title="Back to devices" onClick={() => go('home')}><ArrowLeft size={17} /></button>}
          <div className={dev ? 'title' : 'stacked'}><h1>{titles[page]}</h1>{page === 'home' ? <p>{online} of 2 connected{st.hands_off ? ', running on their own memory' : ''}</p> : dev && <><LinkLine d={dev} /><Batt d={dev} /></>}</div>
        </div>
        <div className="grow" />
        {cfg.auto_switch && st.exe && <span className="exe hint">In front: {st.exe}</span>}
        {page !== 'profiles' && page !== 'settings' && <label className="prof"><span>Profile</span><select value={profile.id} onChange={e => invoke('choose_profile', { id: e.target.value })}>{cfg.profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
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
      {(models.mouse || models.keyboard) && <Stage3D mouseColor={finish(cfg, st)} mouseHere={st.mouse.connected && !st.hands_off} kbHere={st.keyboard.connected && !st.hands_off} layout={boot.layout} bank={st.bank} recording={st.recording} pressed={st.pressed} />}
      <div aria-live="polite">{toast && <div className={'toast' + (toast.bad ? ' bad' : '')}>{toast.text}</div>}</div>
    </div>
  );
}

const LINKS: Record<string, LucideIcon> = { 'USB cable': Cable, Lightspeed: Zap, Bluetooth };
function LinkLine({ d }: { d: Device }) {
  const I = !d.connected ? Unplug : LINKS[d.link] ?? Radio;
  return <span className={'linkline' + (d.connected ? '' : ' off')}><I size={16} />{d.connected ? d.link : 'Asleep or out of range'}</span>;
}

/** Mouse finish: the setting, or what the mouse reported, or grey. */
const finish = (cfg: Config, st: AppState): MouseColor => cfg.mouse_color === 'graphite' || cfg.mouse_color === 'midgrey' ? cfg.mouse_color : st.mouse_color === 'graphite' ? 'graphite' : 'midgrey';
// Camera on Home: the whole desk, and where it flies when a quick card is in use.
const HOME: Record<'all' | 'light' | 'gkeys' | 'mouse' | 'status', View> = {
  all: { target: [0.1, 0.0, 0.03], az: 0, el: 88, dist: 1.02 },
  light: { target: kbPoint(11.9, 3.6, 0.0), az: 0, el: 62, dist: 0.6 },
  gkeys: { target: kbPoint(1.6, 4.3, 0.0), az: -30, el: 50, dist: 0.3 },
  mouse: mouseView({ target: [0.003, 0.015, 0.004], az: 150, el: 48, dist: 0.3 }),
  status: { target: [0.1, 0.0, 0.03], az: 0, el: 88, dist: 1.02 },
};
const lightName = (l: Lighting) => {
  const layer = l.overlay ? ` + ${EFFECTS.find(e => e[0] === l.overlay)?.[1]}` : l.game === 'eve' ? ' + EVE events' : '';
  return l.mode === 'keys' ? 'Custom colours' + layer : l.mode === 'effect' ? EFFECTS.find(e => e[0] === l.effect)?.[1] + layer : l.mode === 'onboard' ? 'Keyboard memory' : 'Off';
};
const devLine = (d: Device) => !d.connected ? 'Asleep or out of range' : d.battery ? `${d.link}, ${d.battery.charging && d.battery.percent === 0 ? 'charging' : d.battery.percent + '%'}` : d.link;

function HomePage(c: Ctx) {
  const { boot, cfg, st, profile, bank, go, edit, editBank, editProfile } = c;
  const models = useModels();
  const [focus, setFocus] = useState<keyof typeof HOME>('all');
  const t = useRef<number>();
  if (models.mouse === false && models.keyboard === false) return <HomeCards {...c} />;
  // Using a card (a click or the keyboard inside it) sends the camera to what it controls;
  // leaving the card sends it back over the desk. Hovering alone moves nothing.
  const aim = (f: keyof typeof HOME) => ({
    onPointerDown: () => { clearTimeout(t.current); setFocus(f); },
    onFocus: () => { clearTimeout(t.current); setFocus(f); },
    onPointerLeave: () => { clearTimeout(t.current); t.current = window.setTimeout(() => setFocus('all'), 700); },
    onBlur: (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { clearTimeout(t.current); t.current = window.setTimeout(() => setFocus('all'), 700); } },
  });
  const l = bank.lighting, m = profile.mouse;
  const setMouse = (f: (m: MouseCfg) => void) => editProfile(p => f(p.mouse));
  const all = items(boot, cfg);
  const favs = all.filter(i => cfg.favorites.includes(i.id));
  const looks = [...favs, ...all.filter(i => i.kind === 'animated' && !favs.includes(i))].slice(0, 6);
  const isOn = (v: Lighting) => v.mode === l.mode && (v.mode === 'keys' ? JSON.stringify(v.keys) === JSON.stringify(l.keys) : v.effect === l.effect && (v.overlay ?? null) === (l.overlay ?? null));
  const labels: Spot[] = [
    { id: 'keyboard', on: 'world', at: kbPoint(0.2, 0.2, 0.02), side: 'l', title: 'G915', lines: [devLine(st.keyboard)], icon: <KbIcon size={15} /> },
    { id: 'mouse', at: [0.0, 0.04, 0.03], side: 'r', title: 'MX Master 3', lines: [devLine(st.mouse)], icon: <MousePointerClick size={15} /> },
  ];
  return (
    <div className="home scroll">
      <div className="home-stage">
        <StageSlot view={HOME[focus]} lit={focus === 'all' || focus === 'status'} spots={focus === 'all' ? labels : []} onPick={id => go(id as Page)} onDevice={d => go(d)} />
        <div className="home-top">
          {st.hands_off
            ? <button className="btn primary" onClick={() => invoke('set_hands_off', { on: false })}><Power size={14} /> Take control</button>
            : <Confirm ask="Hand both devices back to their own memory?" onYes={() => invoke('set_hands_off', { on: true })}><Unplug size={14} /> Release devices</Confirm>}
        </div>
        <p className="stage-hint">Click a device to set it up.</p>
      </div>
      <div className="qcards">
        <section className="card qcard" {...aim('light')}>
          <header><Lightbulb size={17} /><h2>Lighting</h2><button className="link" onClick={() => go('keyboard', { tab: 'light' })}>All lighting <ChevronRight size={14} /></button></header>
          <p className="now">{st.lights_off ? 'Switched off' : st.phase === 'off' ? 'Asleep' : st.phase === 'dim' ? `${lightName(l)}, dimmed` : lightName(l)}</p>
          <Segments wide label="Lighting source" value={l.mode} onChange={v => editBank(b => { b.lighting.mode = v; })} options={[['keys', 'Colours'], ['effect', 'Animation'], ['onboard', 'Keyboard'], ['off', 'Off']]} />
          <div className="looks">{looks.map(it => <button key={it.id} className={'chip' + (isOn(it.look) ? ' on' : '')} aria-pressed={isOn(it.look)} onClick={() => editBank(b => applyLook(b.lighting, it.look))}>{it.name}</button>)}</div>
          <Slider label="Brightness" unit="%" value={cfg.brightness} min={1} max={100} onChange={v => edit(x => { x.brightness = v; })} />
        </section>
        <section className="card qcard" {...aim('gkeys')}>
          <header><Gamepad2 size={17} /><h2>G-keys</h2><Segments label="M bank" value={String(st.bank)} options={[['0', 'M1'], ['1', 'M2'], ['2', 'M3']]} onChange={b => invoke('set_bank', { bank: +b })} /></header>
          <div className="glist">{bank.gkeys.map((g, i) => (
            <button key={i} className={st.pressed.includes('g' + (i + 1)) ? 'down' : ''} onClick={() => go('keyboard', { tab: 'gkeys', g: i })}>
              <kbd>G{i + 1}</kbd><span>{g.type === 'default' ? 'Free' : describe(g, cfg.profiles)}</span><ChevronRight size={14} />
            </button>
          ))}</div>
        </section>
        <section className="card qcard" {...aim('mouse')}>
          <header><MousePointerClick size={17} /><h2>Mouse</h2><button className="link" onClick={() => go('mouse')}>All buttons <ChevronRight size={14} /></button></header>
          <DpiSlider label="Pointer speed" value={m.dpi} range={st.dpi_range} onChange={v => setMouse(x => { x.dpi = v; })} />
          <Segments wide label="Wheel mode" value={m.ratchet ? 'r' : 'f'} options={[['r', 'Ratchet'], ['f', 'Free spin']]} onChange={v => setMouse(x => { x.ratchet = v === 'r'; })} />
          <Select label="Thumb wheel" value={m.thumb} options={THUMB} onChange={v => setMouse(x => { x.thumb = v; })} />
        </section>
        <section className="card qcard" {...aim('status')}>
          <header><Radio size={17} /><h2>Status</h2></header>
          <dl className="facts bare status">
            <div><dt>Profile</dt><dd>{profile.name}{cfg.auto_switch && st.exe ? <small>{st.exe} in front</small> : null}</dd></div>
            <div><dt>G915</dt><dd>{devLine(st.keyboard)}</dd></div>
            <div><dt>MX Master 3</dt><dd>{devLine(st.mouse)}</dd></div>
            <div><dt>Pointer</dt><dd>{st.dpi} DPI, {st.ratchet ? (m.smartshift ? 'SmartShift' : 'ratchet') : 'free spin'}</dd></div>
            <div><dt>Lights</dt><dd>{st.lights_off ? 'Off' : st.phase === 'awake' ? `On, ${cfg.brightness}%` : st.phase === 'dim' ? 'Dimmed' : 'Asleep'}</dd></div>
          </dl>
        </section>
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
        {device(st.keyboard, 'keyboard', 'G915', 'Keyboard', <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live />, <>
          <div><dt>Lighting</dt><dd>{st.lights_off ? 'Switched off' : st.phase === 'off' ? 'Asleep' : st.phase === 'dim' ? `${light}, dimmed` : light}</dd></div>
          {bank.gkeys.map((g, i) => <div key={i}><dt>G{i + 1}</dt><dd>{g.type === 'default' ? 'Free' : describe(g, cfg.profiles)}</dd></div>)}
        </>)}
        {device(st.mouse, 'mouse', 'MX Master 3', 'Mouse', has3d ? null : <Mouse buttons={profile.mouse.buttons} thumb="" pressed={st.pressed} profiles={cfg.profiles} />, <>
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
const KB: Record<'top' | 'hero' | 'g', View> = {
  top: { target: kbPoint(11.9, 3.7, 0.0), az: 0, el: 68, dist: 0.47 },
  hero: { target: kbPoint(12, 3.4, 0.0), az: -18, el: 34, dist: 0.62 },
  g: { target: kbPoint(4.6, 3.4, 0.0), az: 0, el: 64, dist: 0.36 },
};
/** Leans towards a key without losing the rest of the board. */
function nearKey(k: Key | undefined): View {
  if (!k) return KB.top;
  const p = kbPoint(k.x + k.w / 2, k.y + k.h / 2, 0.0), t = KB.top.target;
  return { target: t.map((v, i) => v + (p[i] - v) * 0.45) as V3, az: (12 - k.x) * 0.6, el: 60, dist: 0.46 };
}
/** M1-M3 on the 3D board switch banks; anything else goes to the page. */
const bankOr = (f: (id: string, drag: boolean) => void) => (id: string, drag: boolean) => { const m = /^m([123])$/.exec(id); if (m) { if (!drag) invoke('set_bank', { bank: +m[1] - 1 }); } else if (id !== 'mr') f(id, drag); };

type KTab = 'light' | 'gkeys' | 'remap' | 'game' | 'onboard' | 'device';
function KeyboardPage(c: Ctx) {
  const three = !!useModels().keyboard;
  const [tab, setTab] = useState<KTab>((c.intent?.tab as KTab) ?? 'light');
  return (
    <div className="detail">
      <Rail value={tab} onChange={setTab} items={[['light', 'Lighting', Lightbulb], ['gkeys', 'G-keys', Gamepad2], ['remap', 'Remap keys', Repeat2], ['game', 'Game mode', Joystick], ['onboard', 'On the keyboard', Cpu], ['device', 'Keyboard settings', Cog]]} />
      <div className="scroll" key={tab}><div className="page">
        {tab === 'light' && <LightTab {...c} three={three} />}
        {tab === 'gkeys' && <GTab {...c} three={three} />}
        {tab === 'remap' && <RemapTab {...c} three={three} />}
        {tab === 'game' && <GameTab {...c} three={three} />}
        {tab === 'onboard' && <MemoryTab {...c} />}
        {tab === 'device' && <KbSettings {...c} three={three} />}
      </div></div>
    </div>
  );
}

function KbSettings({ cfg, st, edit, three }: Ctx & { three: boolean }) {
  return (
    <>
      {three && <StageSlot className="kbslot" view={KB.hero} />}
      <div className={'cols' + (three ? ' under' : '')}>
        <div className="stack">
          <Card title="Lights when idle" icon={Moon}>
            <Select label="Dim after" value={String(cfg.sleep.dim_secs)} options={times(cfg.sleep.dim_secs)} onChange={v => edit(c => { c.sleep.dim_secs = +v; })} />
            <Slider label="Dim to" unit="%" min={5} max={90} value={cfg.sleep.dim_level} onChange={v => edit(c => { c.sleep.dim_level = v; })} />
            <Select label="Off after" value={String(cfg.sleep.off_secs)} options={times(cfg.sleep.off_secs)} onChange={v => edit(c => { c.sleep.off_secs = +v; })} />
            <Select label="Going off" value={cfg.sleep.off_anim} options={[['crt', 'Old TV'], ['fade', 'Fade']]} onChange={v => edit(c => { c.sleep.off_anim = v; })} />
            <button className="btn" disabled={!st.keyboard.connected} onClick={() => invoke('preview_off')}>Preview off and wake</button>
          </Card>
        </div>
        <div className="stack">
          <Card title="Brightness" icon={Lightbulb}><Slider label="All lighting" unit="%" value={cfg.brightness} min={1} max={100} onChange={v => edit(x => { x.brightness = v; })} /><p className="hint">The brightness key on the keyboard changes this too.</p></Card>
          <About d={st.keyboard} rows={[['Lighting frames', `${st.fps} per second`]]} />
        </div>
      </div>
    </>
  );
}
/** Battery, link and firmware of one device, as G HUB shows them. */
function About({ d, rows }: { d: Device; rows: [string, string][] }) {
  const b = d.battery;
  return (
    <Card title="Device" icon={Cpu}>
      <dl className="facts bare">
        <div><dt>Battery</dt><dd>{!d.connected ? 'Not connected' : b ? (b.charging && b.percent === 0 ? 'Charging' : `${b.percent}%${b.charging ? ', charging' : ''}`) : 'Not reported'}</dd></div>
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
  const colors = useMemo(() => Object.fromEntries(boot.layout.map(k => [k.id, (keys.includes(k.id) ? [255, 40, 24] : gameable(k) ? [60, 66, 78] : [0, 0, 0]) as Rgb])), [boot.layout, keys]);
  return (
    <>
      {three
        ? <StageSlot className="kbslot" view={KB.top} keyColors={colors} onKey={bankOr((id, d) => { if (!d) toggle(id); })} usable={ok} />
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} colors={colors} filter={gameable} onKey={(k, d) => { if (!d) toggle(k.id); }} />}
      <div className="cols under">
        <Card title="Game mode" icon={Joystick}>
          <p className="hint">Pick the keys you do not want to hit by accident while gaming. The game mode button on the keyboard (the joystick, next to the Bluetooth button) turns them off; press it again to bring them back. The keyboard does this itself, so it works in every game.</p>
          <div className="gamelist">{keys.length ? keys.map(k => <button key={k} className="btn on" title="Keep this key working" onClick={() => toggle(k)}>{keyName(k)} <X size={13} /></button>) : <span className="hint">No keys chosen yet.</span>}</div>
          <div className="inline gap"><span className="hint">{keys.length} of 16 keys, in the {profile.name} profile.</span><button className="btn" onClick={() => editProfile(p => { p.game_keys = [...GAME_DEFAULT]; })}>Restore default</button></div>
        </Card>
        <Card title="How it works" icon={Gamepad2}>
          <dl className="facts bare">
            <div><dt>Red keys</dt><dd>Turned off in game mode</dd></div>
            <div><dt>Grey keys</dt><dd>Click to add them</dd></div>
            <div><dt>Dark keys</dt><dd>The keyboard cannot turn these off</dd></div>
          </dl>
          <p className="hint gap">Remap keys has a second list, Ignored keys, which works all the time while a profile is active.</p>
        </Card>
      </div>
    </>
  );
}

function Rail<T extends string>({ value, items, onChange }: { value: T; items: [T, string, LucideIcon][]; onChange: (v: T) => void }) {
  return <nav className="rail" aria-label="Section">{items.map(([v, n, I]) => <button key={v} className={v === value ? 'on' : ''} aria-current={v === value ? 'page' : undefined} onClick={() => onChange(v)}><I size={17} />{n}</button>)}</nav>;
}

function LightTab({ boot, cfg, st, bank, edit, editBank, fail, three }: Ctx & { three: boolean }) {
  const l = bank.lighting;
  const [brush, setBrush] = useState<Rgb>([0, 215, 255]);
  const undo = useRef<Record<string, Rgb>[]>([]);
  const [, bump] = useState(0);
  const set = (f: (l: Lighting) => void) => editBank(b => f(b.lighting));
  const remember = () => { undo.current = [...undo.current.slice(-30), l.keys]; bump(n => n + 1); };
  useEffect(() => { undo.current = []; }, [st.bank, st.profile]);
  const apply = (ids: string[], color = brush) => set(x => { x.mode = 'keys'; ids.forEach(i => { x.keys[i] = color; }); });
  const fx = EFFECTS.find(e => e[0] === l.effect)!;
  return (
    <>
      {three
        ? <StageSlot className="kbslot" view={KB.top} keyColors={l.mode === 'keys' ? l.keys : null} onKey={bankOr(l.mode === 'keys' ? (id, drag) => { if (!drag) remember(); apply([id]); } : () => {})} usable={id => l.mode === 'keys' && boot.layout.some(k => k.id === id)} />
        : <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live colors={l.mode === 'keys' ? l.keys : undefined} onBank={b => invoke('set_bank', { bank: b })}
          onKey={l.mode === 'keys' ? (k, drag) => { if (!drag) remember(); apply([k.id]); } : undefined} />}
      <div className="lightcols">
        <div className="stack tune"><Card>
          <Segments wide label="Lighting source" value={l.mode} onChange={m => set(x => { x.mode = m; })} options={[['keys', 'Colours'], ['effect', 'Animation'], ['onboard', 'Keyboard'], ['off', 'Off']]} />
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
          {l.mode === 'onboard' && <p className="hint">The keyboard plays the colour map stored inside it. The picture above is an approximation, since the firmware does not let that map be read.</p>}
          {l.mode === 'off' && <p className="hint">No lighting on M{st.bank + 1}.</p>}
          <Slider label="Brightness" unit="%" value={cfg.brightness} min={1} max={100} onChange={v => edit(x => { x.brightness = v; })} />
          </Card>
          {(l.mode === 'keys' || l.mode === 'effect') && (
            <Card title="Extra layers" icon={Layers}>
              <Select label="On key press" value={l.overlay ?? ''} options={[['', 'Nothing extra'], ...LAYERS.map(id => [id, EFFECTS.find(e => e[0] === id)![1]] as [string, string])]} onChange={v => set(x => { x.overlay = v || null; })} />
              {l.overlay && !(l.mode === 'effect' && fx[2] > 0) && <Color label="Press colour" value={l.a} onChange={v => set(x => { x.a = v; })} />}
              <Toggle label="EVE Online events" hint="Damage, repairs, tackle, jumps and bounties from EVE's own log files. Lights only." value={l.game === 'eve'} onChange={v => set(x => { x.game = v ? 'eve' : null; })} />
              {l.game === 'eve' && <button className="btn" onClick={() => invoke('eve_demo').catch(fail)}><Play size={14} /> Show the events</button>}
            </Card>
          )}
        </div>
        <Gallery boot={boot} cfg={cfg} current={l} edit={edit} fail={fail} onApply={v => { remember(); set(x => applyLook(x, v)); }} />
      </div>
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
        ? <StageSlot className="kbslot" view={KB.g} selected={'g' + (g + 1)} onPick={id => setG(+id[1] - 1)} onKey={bankOr(id => setG(+id[1] - 1))} usable={id => /^g\d$/.test(id) || /^m[123]$/.test(id)} marked={['g' + (g + 1)]}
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
  return (
    <>
      {three
        ? <StageSlot className="kbslot" view={nearKey(boot.layout.find(k => k.id === sel))} onKey={bankOr((id, d) => { if (!d) setSel(id); })} usable={id => boot.layout.some(k => k.id === id && k.scan !== 0) || /^m[123]$/.test(id)} marked={[sel]} />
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

const STORED: [string, string][] = [['12', 'Custom map already stored'], ['1', 'One colour'], ['10', 'Breathing'], ['3', 'Colour cycle'], ['0', 'Off']];
function MemoryTab({ boot, st, fail }: Ctx) {
  const [m, setM] = useState<Memory | null>(null);
  const [slot, setSlot] = useState(0);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [keys, setKeys] = useState<(string[] | null)[]>([null, null, null, null, null]);
  const [fx, setFx] = useState(''); const [color, setColor] = useState<Rgb>([0, 215, 255]); const [period, setPeriod] = useState(3000);
  const run = async (what: string, f: () => Promise<string | void>) => { setBusy(what); setMsg(''); try { const r = await f(); if (r) setMsg(r); setM(await invoke<Memory>('onboard_read')); } catch (e) { fail(e); } setBusy(''); };
  useEffect(() => { if (st.keyboard.connected) run('Reading the keyboard…', async () => {}); else setM(null); }, [st.keyboard.connected]);
  useEffect(() => { setKeys([null, null, null, null, null]); setFx(''); }, [slot]);
  if (!st.keyboard.connected) return <p className="hint">Connect the keyboard to see what it has stored.</p>;
  if (!m) return <p className="hint" aria-busy="true">{busy || 'The memory could not be read.'}</p>;
  const s = m.slots[slot];
  const dirty = fx !== '' || keys.some(k => k !== null);
  const write = () => run('Writing…', async () => {
    const edit: Record<string, unknown> = {};
    if (keys.some(k => k !== null)) edit.gkeys = s.gkeys.map((g, i) => (keys[i] === null ? g : toUsage(keys[i]!, boot.layout)));
    if (fx !== '') Object.assign(edit, { effect: +fx, color, period_ms: period });
    const b = await invoke<string>('onboard_write', { slot, edit });
    setKeys([null, null, null, null, null]); setFx('');
    return `Slot ${slot + 1} written and read back correctly. Backup: ${b}`;
  });
  return (
    <div className="cols">
      <div className="stack"><Card>
        <Segments wide label="Slot" value={String(slot)} onChange={v => setSlot(+v)} options={[['0', 'Slot 1'], ['1', 'Slot 2'], ['2', 'Slot 3']]} />
        <dl className="facts">
          <div><dt>State</dt><dd>{s.valid ? (m.active === slot ? 'Selected, checksum valid' : 'Checksum valid') : 'Checksum wrong'}</dd></div>
          <div><dt>Key lighting</dt><dd>{s.light.name}</dd></div><div><dt>Logo</dt><dd>{s.logo.name}</dd></div>
          <div><dt>Dims after</dt><dd>{s.dim_secs} s</dd></div><div><dt>Off after</dt><dd>{s.off_secs} s</dd></div>
        </dl>
        </Card><Card title="G-keys without the app" icon={Gamepad2}>
        {s.gkeys.map((g, i) => (
          <div className="sub line" key={i}><b>G{i + 1}: {keys[i] === null ? usageName(g, boot.layout) : usageName(toUsage(keys[i]!, boot.layout), boot.layout) + ' (not written yet)'}</b>
            {keys[i] === null ? <button className="btn" onClick={() => setKeys(k => k.map((x, j) => (j === i ? [] : x)))}>Change</button> : <KeyCapture keys={keys[i]!} extra={[]} onChange={v => setKeys(k => k.map((x, j) => (j === i ? v : x)))} />}</div>
        ))}
        <p className="hint">One key plus modifiers per G-key. Macros and apps need Better G-Hub running.</p>
      </Card></div>
      <div className="stack"><Card title="Lighting without the app" icon={Lightbulb}>
        <Select label="Stored lighting" value={fx} onChange={setFx} options={[['', `Keep: ${s.light.name}`], ...STORED]} />
        {(fx === '1' || fx === '10') && <Color label="Colour" value={color} onChange={setColor} />}
        {(fx === '10' || fx === '3') && <Slider label="Cycle length" unit=" ms" min={500} max={20000} step={100} value={period} onChange={setPeriod} />}
        <p className="hint">The per-key colour map lives in a part of the keyboard with no documented way to write it. It can be selected here, not redrawn.</p>
        <div className="inline gap">
          <Confirm className="btn primary" disabled={!dirty || !!busy || !s.valid} ask={`Overwrite slot ${slot + 1}? A backup is made first.`} onYes={write}>Write to keyboard</Confirm>
          <button className="btn" disabled={!!busy || m.active === slot} onClick={() => run('Selecting…', () => invoke('onboard_select', { slot }))}>Select this slot</button>
        </div>
        {(busy || msg) && <p className="hint" role="status">{busy || msg}</p>}
        </Card><Card title="Backups" icon={Copy}>
        <button className="btn" disabled={!!busy} onClick={() => run('Reading everything twice…', async () => 'Saved ' + await invoke<string>('onboard_backup'))}>Back up now</button>
        <div className="list plain">{m.backups.map(b => <div key={b}><span>{b}</span><Confirm disabled={!!busy} ask="Overwrite all three slots?" onYes={() => run('Restoring…', async () => { await invoke('onboard_restore', { name: b }); return 'Restored.'; })}>Restore</Confirm></div>)}</div>
        </Card><Card title="Who is in charge" icon={Cpu}>
        <Toggle label="Leave the devices alone" hint="Both run from their own memory until you take control back" value={st.hands_off} onChange={on => invoke('set_hands_off', { on })} />
      </Card></div>
    </div>
  );
}

function MousePage({ boot, cfg, st, profile, edit, editProfile, intent }: Ctx) {
  const [tab, setTab] = useState<'buttons' | 'pointer' | 'device'>((intent?.tab as 'buttons') ?? 'buttons');
  const [sel, setSel] = useState('gesture');
  const [focus, setFocus] = useState<string | null>(null);
  const has3d = !!useModels().mouse;
  const m = profile.mouse;
  const set = (f: (m: MouseCfg) => void) => editProfile(p => f(p.mouse));
  useEffect(() => { if (has3d) return; const p = st.pressed.find(x => PARTS[x]); if (p) setSel(p); }, [st.pressed, has3d]);
  useEffect(() => { setFocus(null); }, [tab]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocus(null); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const thumb = (
    <>
      <Select label="Turning it" value={m.thumb} options={THUMB} onChange={v => set(x => { x.thumb = v; })} />
      {m.thumb === 'custom' && <><div className="sub"><b>Turn left</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_left} onChange={a => set(x => { x.thumb_left = a; })} /></div><div className="sub"><b>Turn right</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_right} onChange={a => set(x => { x.thumb_right = a; })} /></div></>}
      {m.thumb !== 'native' && <Slider label="Speed" unit="x" min={0.2} max={5} step={0.1} value={m.thumb_speed} onChange={v => set(x => { x.thumb_speed = v; })} />}
      <Toggle label="Reverse direction" value={m.thumb_invert} onChange={v => set(x => { x.thumb_invert = v; })} />
      {m.thumb === 'scroll' && <p className="hint">If an app scrolls unevenly, give it a profile with whole notches or Shift + wheel.</p>}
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
  const rail = <Rail value={tab} onChange={setTab} items={[['buttons', 'Buttons', MousePointerClick], ['pointer', 'Point and scroll', Gauge], ['device', 'Mouse settings', Cog]]} />;
  const settings = (
    <>
      <Card title="Look" icon={Palette}>
        <div className="field"><b>Colour of the mouse</b><Segments wide label="Mouse colour" value={cfg.mouse_color ?? 'auto'} options={[['auto', st.mouse_color ? `Auto (${st.mouse_color === 'graphite' ? 'Graphite' : 'Mid Grey'})` : 'Auto'], ['midgrey', 'Mid Grey'], ['graphite', 'Graphite']]} onChange={v => edit(c => { c.mouse_color = v as Config['mouse_color']; })} /></div>
        <p className="hint">Auto uses the colour the mouse reports about itself.</p>
      </Card>
      <About d={st.mouse} rows={[['Pointer range', `${st.dpi_range[0]} to ${st.dpi_range[1]} DPI, every ${st.dpi_range[2]}`]]} />
    </>
  );
  if (has3d) {
    const pick = (id: string) => { setFocus(id); if (tab === 'buttons') setSel(id); };
    const spots: Spot[] = tab === 'buttons'
      ? (['middle', 'shift', 'thumb', 'forward', 'back', 'gesture'] as const).map(id => ({
        id, at: ANCHORS[id], side: (['thumb', 'forward', 'back', 'gesture'].includes(id) ? 'l' : 'r') as 'l' | 'r', title: PARTS[id].name,
        lines: [id === 'thumb' ? thumbName(m.thumb) : describe(m.buttons[id] ?? { type: 'default' }, cfg.profiles)],
      }))
      : [
        { id: 'wheel', at: ANCHORS.wheel, side: 'r', title: 'Scroll wheel', lines: [m.ratchet ? (m.smartshift ? `SmartShift, force ${Math.min(100, m.threshold)}` : 'Ratchet') : 'Free spin', m.wheel_invert ? 'Reversed' : 'Standard direction'] },
        { id: 'thumb', at: ANCHORS.thumb, side: 'l', title: 'Thumb wheel', lines: [thumbName(m.thumb), m.thumb === 'native' ? 'Windows default' : `Speed ${m.thumb_speed}x${m.thumb_invert ? ', reversed' : ''}`] },
        { id: 'pointer', at: ANCHORS.pointer, side: 'r', title: 'Pointer speed', lines: [`${m.dpi} DPI`] },
      ];
    const cur = tab === 'device' ? null : focus;
    const view = cur ? closeView(cur) : tab === 'buttons' ? OVERVIEW : tab === 'device' ? { ...OVERVIEW, az: 205, el: 24, dist: 0.34 } : TOPVIEW;
    const ps: Record<string, [string, string, React.ReactNode]> = {
      wheel: ['Scroll wheel', 'MagSpeed wheel on top', wheel],
      thumb: ['Thumb wheel', 'The steel wheel on the side', thumb],
      pointer: ['Pointer speed', 'Sensor resolution', <DpiSlider label="Pointer speed" value={m.dpi} range={st.dpi_range} onChange={v => set(x => { x.dpi = v; })} />],
    };
    return (
      <div className="detail">
        {rail}
        <div className="bench studio">
          <div className="stage3d">
            <StageSlot view={mouseView(view)} spots={tab === 'device' ? [] : spots} selected={cur ?? undefined} onPick={pick} />
            {cur && <button className="btn overview" onClick={() => setFocus(null)}><ArrowLeft size={14} /> Whole mouse</button>}
            <p className="stage-hint">Click a button on the mouse or a label.</p>
          </div>
          <section className="scroll inspect">
            {tab === 'device' ? <div className="stack">{settings}</div> : tab === 'buttons' ? (cur ? <>
              <h2>{PARTS[cur].name}</h2>
              <p className="hint">{PARTS[cur].hint}</p>
              {cur === 'thumb' ? thumb : <ActionEditor key={st.profile + cur} kind={cur === 'gesture' ? 'gesture' : 'button'} boot={boot} profiles={cfg.profiles} value={m.buttons[cur] ?? { type: 'default' }} onChange={a => set(x => { x.buttons[cur] = a; })} />}
            </> : <PartList items={spots} onPick={pick} title="Buttons" hint="Pick a button on the mouse or in this list." />)
              : (cur && ps[cur] ? <><h2>{ps[cur][0]}</h2><p className="hint">{ps[cur][1]}</p>{ps[cur][2]}</> : <PartList items={spots} onPick={pick} title="Point and scroll" hint="Pick a wheel or the pointer." />)}
          </section>
        </div>
      </div>
    );
  }
  return (
    <div className="detail">
      {rail}
      {tab === 'device' ? <div className="scroll"><div className="page cols"><div className="stack">{settings}</div></div></div> : tab === 'buttons' ? (
        <div className="bench">
          <div className="scroll stage"><Mouse buttons={m.buttons} thumb={thumbName(m.thumb)} selected={sel} pressed={st.pressed} profiles={cfg.profiles} onPick={setSel} /></div>
          <section className="scroll inspect">
            <h2>{PARTS[sel].name}</h2>
            <p className="hint">{PARTS[sel].hint}</p>
            {sel === 'thumb' ? thumb : <ActionEditor key={st.profile + sel} kind={sel === 'gesture' ? 'gesture' : 'button'} boot={boot} profiles={cfg.profiles} value={m.buttons[sel] ?? { type: 'default' }} onChange={a => set(x => { x.buttons[sel] = a; })} />}
          </section>
        </div>
      ) : (
        <div className="scroll"><div className="page cols">
          <div className="stack">
            <Card title="Pointer" icon={Gauge}><DpiSlider label="Pointer speed" value={m.dpi} range={st.dpi_range} onChange={v => set(x => { x.dpi = v; })} /></Card>
            <Card title="Main wheel" icon={MousePointerClick}>{wheel}</Card>
          </div>
          <Card title="Thumb wheel" icon={Repeat2}>{thumb}</Card>
        </div></div>
      )}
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
      <Card title="Activity" icon={Radio}><pre className="log" tabIndex={0}>{logs.join('\n') || 'Nothing yet.'}</pre></Card>
    </div></div>
  );
}
