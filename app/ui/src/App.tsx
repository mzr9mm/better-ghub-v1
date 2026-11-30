import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Home, Keyboard as KbIcon, Layers, Mouse as MsIcon, Moon, Plus, Settings as Cog, Sun, Trash2, Undo2, Copy, RefreshCw, FolderOpen, Power } from 'lucide-react';
import { describe, hex, invoke, keyName, listen, setExtra, toUsage, usageName, type Action, type AppState, type Bank, type Boot, type Config, type Device, type Key, type Lighting, type Memory, type MouseCfg, type Profile, type Rgb } from './api';
import { ActionEditor, Color, Confirm, KeyCapture, Segments, Select, Slider, Toggle } from './controls';
import { Keyboard } from './Keyboard';
import { Mouse, PARTS } from './Mouse';

type Page = 'home' | 'keyboard' | 'mouse' | 'profiles' | 'settings';
interface Ctx { boot: Boot; cfg: Config; st: AppState; profile: Profile; bank: Bank; edit: (f: (c: Config) => void) => void; editProfile: (f: (p: Profile) => void) => void; editBank: (f: (b: Bank) => void) => void; go: (p: Page) => void; fail: (e: unknown) => void }

const EFFECTS: [string, string, 0 | 1 | 2][] = [['aurora', 'Aurora', 0], ['plasma', 'Plasma', 2], ['rain', 'Code rain', 1], ['ember', 'Ember', 0], ['starlight', 'Starlight', 2], ['breathing', 'Breathing', 2], ['scanner', 'Scanner', 2], ['wave', 'Rainbow wave', 0], ['cycle', 'Colour cycle', 0], ['ripple', 'Ripple on press', 2], ['reactive', 'Key flash', 2]];
const THUMB: [string, string][] = [['scroll', 'Scroll sideways (smooth)'], ['scrollNotched', 'Scroll sideways (whole notches)'], ['shiftScroll', 'Shift + wheel'], ['zoom', 'Zoom'], ['volume', 'Volume'], ['tabs', 'Switch tabs'], ['custom', 'Custom actions'], ['native', 'Hardware default']];
const thumbName = (t: string) => THUMB.find(x => x[0] === t)?.[1] ?? t;

function Batt({ d }: { d: Device }) {
  if (!d.connected) return <span className="batt none">Offline</span>;
  if (!d.battery) return <span className="batt none">{d.link}</span>;
  const b = d.battery, I = b.charging ? BatteryCharging : b.percent > 60 ? BatteryFull : b.percent > 20 ? BatteryMedium : BatteryLow;
  return <span className={'batt' + (b.percent <= 20 && !b.charging ? ' low' : '')} title={b.detail}><I size={17} />{b.percent}%</span>;
}

export default function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [st, setSt] = useState<AppState | null>(null);
  const [page, go] = useState<Page>('home');
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [error, setError] = useState('');
  const cfgRef = useRef<Config | null>(null);
  const timer = useRef<number>();
  const fail = useCallback((e: unknown) => setToast({ text: String(e instanceof Error ? e.message : e), bad: true }), []);

  useEffect(() => {
    invoke<Boot>('boot').then(b => { setExtra(b.extra); setBoot(b); setCfg(b.config); cfgRef.current = b.config; setSt(b.state); }).catch(e => setError(String(e)));
    let seen = 0;
    const offs = [
      listen<AppState>('state', s => { setSt(s); if (s.notice_id > seen) { if (s.notice) setToast({ text: s.notice, bad: false }); seen = s.notice_id; } }),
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
    boot, cfg, st, profile, bank: profile.banks[st.bank], edit, go, fail,
    editProfile: f => edit(c => { const p = c.profiles.find(p => p.id === profile.id); if (p) f(p); }),
    editBank: f => edit(c => { const p = c.profiles.find(p => p.id === profile.id); if (p) f(p.banks[st.bank]); }),
  };
  const nav: [Page, string, typeof Home, Device?][] = [['home', 'Home', Home], ['keyboard', 'G915', KbIcon, st.keyboard], ['mouse', 'MX Master 3', MsIcon, st.mouse], ['profiles', 'Profiles', Layers], ['settings', 'Settings', Cog]];
  return (
    <div className="app">
      <nav aria-label="Main">
        {nav.map(([id, name, I, d]) => <button key={id} className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><I size={18} /><span>{name}</span>{d && <Batt d={d} />}</button>)}
        <div className="grow" />
        <button onClick={() => edit(c => { c.theme = c.theme === 'dark' ? 'light' : 'dark'; })}>{cfg.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}<span>{cfg.theme === 'dark' ? 'Light theme' : 'Dark theme'}</span></button>
      </nav>
      <div className="body">
        <header>
          <label className="prof"><span>Profile</span><select value={profile.id} onChange={e => invoke('choose_profile', { id: e.target.value })}>{cfg.profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <Segments label="M bank" value={String(st.bank)} options={[['0', 'M1'], ['1', 'M2'], ['2', 'M3']]} onChange={b => invoke('set_bank', { bank: +b })} />
          <div className="grow" />
          {cfg.auto_switch && st.exe && <span className="exe">In front: <b>{st.exe}</b></span>}
        </header>
        {st.hands_off && <div className="banner"><span>The devices are running on their own memory. Better G-Hub is not touching them.</span><button className="btn primary" onClick={() => invoke('set_hands_off', { on: false })}>Take control</button></div>}
        {(st.ghub || st.options) && !st.hands_off && (
          <div className="banner warn">
            <span>{st.ghub && st.options ? 'G HUB and Options+ are' : st.ghub ? 'G HUB is' : 'Options+ is'} also running and will fight over the devices.</span>
            {st.ghub && <button className="btn" onClick={() => invoke<string[]>('stop_conflict', { which: 'ghub' }).catch(fail)}>Stop G HUB</button>}
            {st.options && <button className="btn" onClick={() => invoke<string[]>('stop_conflict', { which: 'options' }).catch(fail)}>Stop Options+</button>}
          </div>
        )}
        <main key={page}>
          {page === 'home' && <HomePage {...ctx} />}
          {page === 'keyboard' && <KeyboardPage {...ctx} />}
          {page === 'mouse' && <MousePage {...ctx} />}
          {page === 'profiles' && <ProfilesPage {...ctx} />}
          {page === 'settings' && <SettingsPage {...ctx} />}
        </main>
      </div>
      <div aria-live="polite">{toast && <div className={'toast' + (toast.bad ? ' bad' : '')}>{toast.text}</div>}</div>
    </div>
  );
}

function HomePage({ boot, cfg, st, profile, bank, go }: Ctx) {
  const l = bank.lighting;
  const light = l.mode === 'keys' ? 'Custom colours' : l.mode === 'effect' ? EFFECTS.find(e => e[0] === l.effect)?.[1] : l.mode === 'onboard' ? 'Keyboard memory' : 'Off';
  return (
    <div className="home">
      <section className={'stage' + (st.keyboard.connected ? '' : ' gone')}>
        <button className="devhead" onClick={() => go('keyboard')}><h1>G915</h1><span>{st.keyboard.connected ? st.keyboard.link : 'Not connected'}</span><Batt d={st.keyboard} /></button>
        <div className="kbwrap" onClick={e => { if (!(e.target as Element).closest('.mkey')) go('keyboard'); }}><Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live onBank={b => invoke('set_bank', { bank: b })} /></div>
        <dl className="facts">
          <div><dt>Lighting</dt><dd>{st.lights_off ? 'Switched off' : st.phase === 'off' ? 'Asleep' : st.phase === 'dim' ? `${light}, dimmed` : light}</dd></div>
          {bank.gkeys.map((g, i) => <div key={i}><dt>G{i + 1}</dt><dd>{g.type === 'default' ? 'Free' : describe(g, cfg.profiles)}</dd></div>)}
        </dl>
      </section>
      <section className={'stage side' + (st.mouse.connected ? '' : ' gone')}>
        <button className="devhead" onClick={() => go('mouse')}><h1>MX Master 3</h1><span>{st.mouse.connected ? st.mouse.link : 'Asleep or out of range'}</span><Batt d={st.mouse} /></button>
        <div className="mswrap" onClick={() => go('mouse')}><Mouse buttons={profile.mouse.buttons} thumb="" pressed={st.pressed} profiles={cfg.profiles} /></div>
        <dl className="facts">
          <div><dt>Pointer</dt><dd>{st.dpi} DPI</dd></div>
          <div><dt>Wheel</dt><dd>{st.ratchet ? (profile.mouse.smartshift ? 'Ratchet, SmartShift' : 'Ratchet') : 'Free spin'}</dd></div>
          <div><dt>Thumb wheel</dt><dd>{thumbName(profile.mouse.thumb)}</dd></div>
          <div><dt>Gesture</dt><dd>{describe(profile.mouse.buttons.gesture, cfg.profiles)}</dd></div>
        </dl>
      </section>
    </div>
  );
}

const GROUPS: [string, (k: Key) => boolean][] = [['All', () => true], ['Letters', k => k.group === 'alpha'], ['Numbers', k => k.group === 'num'], ['F row', k => k.group === 'fn'], ['Modifiers', k => k.group === 'mod'], ['WASD', k => ['w', 'a', 's', 'd'].includes(k.id)], ['Arrows', k => k.group === 'arrow'], ['Navigation', k => k.group === 'nav'], ['Numpad', k => k.group === 'pad'], ['G-keys', k => k.group === 'g'], ['Media', k => k.group === 'media'], ['Logo', k => k.group === 'logo']];
const SWATCHES: Rgb[] = [[255, 255, 255], [255, 0, 0], [255, 90, 0], [255, 180, 0], [225, 255, 0], [0, 255, 40], [0, 215, 255], [0, 110, 255], [110, 30, 255], [255, 20, 140], [0, 0, 0]];

function KeyboardPage(c: Ctx) {
  const [tab, setTab] = useState<'light' | 'gkeys' | 'remap' | 'onboard'>('light');
  return (
    <div className="page">
      <div className="tabs"><Segments label="Section" value={tab} onChange={setTab} options={[['light', 'Lighting'], ['gkeys', 'G-keys'], ['remap', 'Remap keys'], ['onboard', 'Keyboard memory']]} /></div>
      {tab === 'light' && <LightTab {...c} />}
      {tab === 'gkeys' && <GTab {...c} />}
      {tab === 'remap' && <RemapTab {...c} />}
      {tab === 'onboard' && <MemoryTab {...c} />}
    </div>
  );
}

function LightTab({ boot, cfg, st, bank, edit, editBank }: Ctx) {
  const l = bank.lighting;
  const [brush, setBrush] = useState<Rgb>([0, 215, 255]);
  const [name, setName] = useState('');
  const undo = useRef<Record<string, Rgb>[]>([]);
  const [, bump] = useState(0);
  const set = (f: (l: Lighting) => void) => editBank(b => f(b.lighting));
  const remember = () => { undo.current = [...undo.current.slice(-30), l.keys]; bump(n => n + 1); };
  useEffect(() => { undo.current = []; }, [st.bank, st.profile]);
  const apply = (ids: string[], color = brush) => set(x => { x.mode = 'keys'; ids.forEach(i => { x.keys[i] = color; }); });
  const fx = EFFECTS.find(e => e[0] === l.effect)!;
  const all = [...boot.presets, ...cfg.presets.map((p, i) => ({ id: 'user' + i, name: p.name, keys: p.keys }))];
  return (
    <>
      <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live colors={l.mode === 'keys' ? l.keys : undefined} onBank={b => invoke('set_bank', { bank: b })}
        onKey={l.mode === 'keys' ? (k, drag) => { if (!drag) remember(); apply([k.id]); } : undefined} />
      <div className="cols">
        <section>
          <Segments label="Lighting source" value={l.mode} onChange={m => set(x => { x.mode = m; })} options={[['keys', 'Colours'], ['effect', 'Animation'], ['onboard', 'From keyboard'], ['off', 'Off']]} />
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
              <div className="chips">{EFFECTS.map(([id, n]) => <button key={id} className={'btn' + (id === l.effect ? ' on' : '')} aria-pressed={id === l.effect} onClick={() => set(x => { x.effect = id; })}>{n}</button>)}</div>
              <Slider label="Speed" value={l.speed} min={1} max={100} onChange={v => set(x => { x.speed = v; })} />
              {fx[2] > 0 && <div className="inline"><Color label="Main" value={l.a} onChange={v => set(x => { x.a = v; })} />{fx[2] > 1 && <Color label="Background" value={l.b} onChange={v => set(x => { x.b = v; })} />}</div>}
            </>
          )}
          {l.mode === 'onboard' && <p className="hint">The keyboard plays the colour map stored inside it. The picture above is an approximation, since the firmware does not let that map be read.</p>}
          {l.mode === 'off' && <p className="hint">No lighting on M{st.bank + 1}.</p>}
          <Slider label="Brightness" unit="%" value={cfg.brightness} min={1} max={100} onChange={v => edit(x => { x.brightness = v; })} />
        </section>
        <section>
          <h2>Presets</h2>
          <div className="presets">
            {all.map(p => (
              <div key={p.id} className="preset">
                <button onClick={() => { remember(); set(x => { x.mode = 'keys'; x.keys = { ...p.keys }; }); }}>
                  <svg viewBox="0 0 24 7.2" aria-hidden>{boot.layout.filter(k => k.group !== 'media' && k.group !== 'logo').map(k => <rect key={k.id} x={k.x + .08} y={k.y - .9} width={k.w - .16} height={k.h - .16} rx={.15} fill={hex(p.keys[k.id] ?? [0, 0, 0])} />)}</svg>
                  <span>{p.name}</span>
                </button>
                {p.id.startsWith('user') && <button className="icon" aria-label={`Delete ${p.name}`} onClick={() => edit(x => { x.presets.splice(+p.id.slice(4), 1); })}><Trash2 size={14} /></button>}
              </div>
            ))}
          </div>
          <form className="inline" onSubmit={e => { e.preventDefault(); if (name.trim()) { edit(x => { x.presets.push({ name: name.trim(), keys: l.keys }); }); setName(''); } }}>
            <input aria-label="Preset name" placeholder="Name for the current colours" value={name} onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Save preset</button>
          </form>
        </section>
      </div>
    </>
  );
}

function GTab({ boot, cfg, st, bank, editBank }: Ctx) {
  const [g, setG] = useState(0);
  useEffect(() => { const p = st.pressed.find(x => /^g\d$/.test(x)); if (p) setG(+p[1] - 1); }, [st.pressed]);
  const marks = useMemo(() => Object.fromEntries(bank.gkeys.map((a, i) => ['g' + (i + 1), a])), [bank.gkeys]);
  return (
    <>
      <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live selected={['g' + (g + 1)]} marks={marks} filter={k => k.group === 'g'} onKey={k => setG(+k.id[1] - 1)} onBank={b => invoke('set_bank', { bank: b })} />
      <div className="cols">
        <section>
          <h2>M{st.bank + 1} assignments</h2>
          <div className="list">{bank.gkeys.map((a, i) => <button key={i} className={i === g ? 'on' : ''} aria-pressed={i === g} onClick={() => setG(i)}><b>G{i + 1}</b><span>{a.type === 'default' ? 'Nothing' : describe(a, cfg.profiles)}</span></button>)}</div>
          <p className="hint">Press a G-key to select it. To record from the keyboard: press MR, then a G-key, type, then MR again.</p>
        </section>
        <section><h2>G{g + 1}</h2><ActionEditor key={`${st.profile}${st.bank}${g}`} kind="gkey" boot={boot} profiles={cfg.profiles} value={bank.gkeys[g]} onChange={a => editBank(b => { b.gkeys[g] = a; })} /></section>
      </div>
    </>
  );
}

const HWKEYS = ['lwin', 'rwin', 'menu', 'caps', 'ins', 'numlk', 'scrlk'];
function RemapTab({ boot, cfg, st, bank, profile, editBank, editProfile }: Ctx) {
  const [sel, setSel] = useState('caps');
  const list = Object.entries(bank.remaps).filter(([, a]) => a.type !== 'default');
  return (
    <>
      <Keyboard layout={boot.layout} bank={st.bank} pressed={st.pressed} live selected={[sel]} marks={bank.remaps} filter={k => k.scan !== 0} onKey={(k, d) => { if (!d) setSel(k.id); }} onBank={b => invoke('set_bank', { bank: b })} />
      <div className="cols">
        <section>
          <h2>{keyName(sel)} on M{st.bank + 1}</h2>
          <ActionEditor key={`${st.profile}${st.bank}${sel}`} kind="key" boot={boot} profiles={cfg.profiles} value={bank.remaps[sel] ?? { type: 'default' }} onChange={a => editBank(b => { if (a.type === 'default') delete b.remaps[sel]; else b.remaps[sel] = a; })} />
          <p className="hint">Remaps apply to every keyboard on this PC. They do not work in the Better G-Hub window or in windows running as administrator.</p>
        </section>
        <section>
          <h2>Remapped keys</h2>
          {list.length ? <div className="list">{list.map(([k, a]) => <button key={k} className={k === sel ? 'on' : ''} onClick={() => setSel(k)}><b>{keyName(k)}</b><span>{describe(a, cfg.profiles)}</span></button>)}</div> : <p className="hint">Nothing remapped on M{st.bank + 1}. Pick a key above and choose what it should do.</p>}
          <h2>Ignored keys</h2>
          <p className="hint">These do nothing while the {profile.name} profile is active. Useful in games. They still work in the Better G-Hub window and in windows running as administrator.</p>
          <div className="chips">{HWKEYS.map(k => { const on = profile.disabled_keys.includes(k); return <button key={k} className={'btn' + (on ? ' on' : '')} aria-pressed={on} onClick={() => editProfile(p => { p.disabled_keys = on ? p.disabled_keys.filter(x => x !== k) : [...p.disabled_keys, k]; })}>{keyName(k)}</button>; })}</div>
        </section>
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
  if (!st.keyboard.connected) return <p className="hint pad">Connect the keyboard to see what it has stored.</p>;
  if (!m) return <p className="hint pad" aria-busy="true">{busy || 'The memory could not be read.'}</p>;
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
    <div className="cols pad">
      <section>
        <Segments label="Slot" value={String(slot)} onChange={v => setSlot(+v)} options={[['0', 'Slot 1'], ['1', 'Slot 2'], ['2', 'Slot 3']]} />
        <dl className="facts table">
          <div><dt>State</dt><dd>{s.valid ? (m.active === slot ? 'Selected, checksum valid' : 'Checksum valid') : 'Checksum wrong'}</dd></div>
          <div><dt>Key lighting</dt><dd>{s.light.name}</dd></div><div><dt>Logo</dt><dd>{s.logo.name}</dd></div>
          <div><dt>Dims after</dt><dd>{s.dim_secs} s</dd></div><div><dt>Off after</dt><dd>{s.off_secs} s</dd></div>
        </dl>
        <h2>G-keys without the app</h2>
        {s.gkeys.map((g, i) => (
          <div className="sub" key={i}><b>G{i + 1}: {keys[i] === null ? usageName(g, boot.layout) : usageName(toUsage(keys[i]!, boot.layout), boot.layout) + ' (not written yet)'}</b>
            {keys[i] === null ? <button className="btn" onClick={() => setKeys(k => k.map((x, j) => (j === i ? [] : x)))}>Change</button> : <KeyCapture keys={keys[i]!} extra={[]} onChange={v => setKeys(k => k.map((x, j) => (j === i ? v : x)))} />}</div>
        ))}
        <p className="hint">One key plus modifiers per G-key. Macros and apps need Better G-Hub running.</p>
      </section>
      <section>
        <h2>Lighting without the app</h2>
        <Select label="Stored lighting" value={fx} onChange={setFx} options={[['', `Keep: ${s.light.name}`], ...STORED]} />
        {(fx === '1' || fx === '10') && <Color label="Colour" value={color} onChange={setColor} />}
        {(fx === '10' || fx === '3') && <Slider label="Cycle length" unit=" ms" min={500} max={20000} step={100} value={period} onChange={setPeriod} />}
        <p className="hint">The per-key colour map lives in a part of the keyboard with no documented way to write it. It can be selected here, not redrawn.</p>
        <div className="inline">
          <Confirm className="btn primary" disabled={!dirty || !!busy || !s.valid} ask={`Overwrite slot ${slot + 1}? A backup is made first.`} onYes={write}>Write to keyboard</Confirm>
          <button className="btn" disabled={!!busy || m.active === slot} onClick={() => run('Selecting…', () => invoke('onboard_select', { slot }))}>Select this slot</button>
        </div>
        {(busy || msg) && <p className="hint" role="status">{busy || msg}</p>}
        <h2>Backups</h2>
        <button className="btn" disabled={!!busy} onClick={() => run('Reading everything twice…', async () => 'Saved ' + await invoke<string>('onboard_backup'))}>Back up now</button>
        <div className="list plain">{m.backups.map(b => <div key={b}><span>{b}</span><Confirm disabled={!!busy} ask="Overwrite all three slots?" onYes={() => run('Restoring…', async () => { await invoke('onboard_restore', { name: b }); return 'Restored.'; })}>Restore</Confirm></div>)}</div>
        <h2>Who is in charge</h2>
        <Toggle label="Leave the devices alone" hint="Both run from their own memory until you take control back" value={st.hands_off} onChange={on => invoke('set_hands_off', { on })} />
      </section>
    </div>
  );
}

function MousePage({ boot, cfg, st, profile, editProfile }: Ctx) {
  const [sel, setSel] = useState('gesture');
  const m = profile.mouse;
  const set = (f: (m: MouseCfg) => void) => editProfile(p => f(p.mouse));
  useEffect(() => { const p = st.pressed.find(x => PARTS[x]); if (p) setSel(p); }, [st.pressed]);
  return (
    <div className="page mousepage">
      <div className="mslarge"><Mouse buttons={m.buttons} thumb={thumbName(m.thumb)} selected={sel} pressed={st.pressed} profiles={cfg.profiles} onPick={setSel} /></div>
      <div className="stack">
        <section>
          <h2>{PARTS[sel].name}</h2>
          <p className="hint">{PARTS[sel].hint}</p>
          {sel === 'thumb' ? (
            <>
              <Select label="Turning it" value={m.thumb} options={THUMB} onChange={v => set(x => { x.thumb = v; })} />
              {m.thumb === 'custom' && <><div className="sub"><b>Turn left</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_left} onChange={a => set(x => { x.thumb_left = a; })} /></div><div className="sub"><b>Turn right</b><ActionEditor nested kind="wheel" boot={boot} profiles={cfg.profiles} value={m.thumb_right} onChange={a => set(x => { x.thumb_right = a; })} /></div></>}
              {m.thumb !== 'native' && <Slider label="Speed" unit="x" min={0.2} max={5} step={0.1} value={m.thumb_speed} onChange={v => set(x => { x.thumb_speed = v; })} />}
              <Toggle label="Reverse direction" value={m.thumb_invert} onChange={v => set(x => { x.thumb_invert = v; })} />
              {m.thumb === 'scroll' && <p className="hint">If an app scrolls unevenly, give it a profile with whole notches or Shift + wheel.</p>}
            </>
          ) : <ActionEditor key={st.profile + sel} kind={sel === 'gesture' ? 'gesture' : 'button'} boot={boot} profiles={cfg.profiles} value={m.buttons[sel] ?? { type: 'default' }} onChange={a => set(x => { x.buttons[sel] = a; })} />}
        </section>
        <section>
          <h2>Pointer and wheel</h2>
          <Slider label="Pointer speed" unit=" DPI" min={200} max={4000} step={50} value={m.dpi} onChange={v => set(x => { x.dpi = v; })} />
          <Segments label="Wheel mode" value={m.ratchet ? 'r' : 'f'} options={[['r', 'Ratchet'], ['f', 'Free spin']]} onChange={v => set(x => { x.ratchet = v === 'r'; })} />
          <Toggle label="SmartShift" hint="Releases the ratchet on a fast spin" value={m.smartshift} disabled={!m.ratchet} onChange={v => set(x => { x.smartshift = v; })} />
          <Slider label="SmartShift force" min={1} max={100} value={Math.min(100, m.threshold)} disabled={!m.smartshift || !m.ratchet} onChange={v => set(x => { x.threshold = v; })} />
          <Toggle label="Reverse main wheel" value={m.wheel_invert} onChange={v => set(x => { x.wheel_invert = v; })} />
        </section>
      </div>
    </div>
  );
}

function ProfilesPage({ cfg, st, edit }: Ctx) {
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
    <div className="page cols pad">
      <section>
        <div className="list">{cfg.profiles.map(q => <button key={q.id} className={q.id === p.id ? 'on' : ''} aria-pressed={q.id === p.id} onClick={() => setId(q.id)}><b>{q.name}</b><span>{q === cfg.profiles[0] ? 'Everywhere else' : q.apps.join(', ') || 'No apps yet'}{q.id === st.profile ? ' (active)' : ''}</span></button>)}</div>
        <button className="btn" onClick={() => add(p)}><Plus size={14} /> New profile from {p.name}</button>
        <Toggle label="Follow the app in front" hint="Switches to a profile when one of its apps is focused" value={cfg.auto_switch} onChange={v => edit(c => { c.auto_switch = v; })} />
      </section>
      <section>
        <label className="field"><b>Name</b><input value={p.name} onChange={e => edit(c => { c.profiles[i].name = e.target.value; })} /></label>
        {i === 0 ? <p className="hint">This profile is used whenever no other profile matches.</p> : (
          <>
            <h2>Apps</h2>
            {p.apps.length === 0 && <p className="hint">Add an app and this profile turns on when it comes to the front.</p>}
            <div className="chips">{p.apps.map(a => <button key={a} className="btn on" title="Remove" onClick={() => edit(c => { c.profiles[i].apps = c.profiles[i].apps.filter(x => x !== a); })}>{a} <Trash2 size={13} /></button>)}</div>
            <form className="inline" onSubmit={e => { e.preventDefault(); link(manual); setManual(''); }}><input aria-label="Program file" placeholder="game.exe" value={manual} onChange={e => setManual(e.target.value)} /><button className="btn" disabled={!manual.trim()}>Add</button></form>
            <div className="inline"><b className="lbl">Open now</b><button className="icon" aria-label="Refresh list" onClick={load}><RefreshCw size={14} /></button></div>
            <div className="chips">{open.filter(o => !p.apps.includes(o)).map(o => <button key={o} className="btn" onClick={() => link(o)}><Plus size={13} /> {o}</button>)}</div>
            <div className="inline end"><button className="btn" onClick={() => add(p)}><Copy size={14} /> Duplicate</button><Confirm className="btn" ask={`Delete ${p.name}?`} onYes={() => { edit(c => { c.profiles.splice(i, 1); }); setId(cfg.profiles[0].id); }}><Trash2 size={14} /> Delete</Confirm></div>
          </>
        )}
      </section>
    </div>
  );
}

const DIM: [string, string][] = [['0', 'Never'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['1800', '30 minutes']];
const times = (v: number): [string, string][] => (DIM.some(d => d[0] === String(v)) ? DIM : [...DIM, [String(v), `${v} seconds`]]);
function SettingsPage({ boot, cfg, st, edit, fail }: Ctx) {
  const [auto, setAuto] = useState(boot.autostart);
  const [logs, setLogs] = useState<string[]>([]);
  useEffect(() => { const t = () => invoke<string[]>('logs').then(l => setLogs([...l].reverse())).catch(() => {}); t(); const i = setInterval(t, 1500); return () => clearInterval(i); }, []);
  return (
    <div className="page cols pad">
      <section>
        <h2>Keyboard lights when idle</h2>
        <Select label="Dim after" value={String(cfg.sleep.dim_secs)} options={times(cfg.sleep.dim_secs)} onChange={v => edit(c => { c.sleep.dim_secs = +v; })} />
        <Slider label="Dim to" unit="%" min={5} max={90} value={cfg.sleep.dim_level} onChange={v => edit(c => { c.sleep.dim_level = v; })} />
        <Select label="Off after" value={String(cfg.sleep.off_secs)} options={times(cfg.sleep.off_secs)} onChange={v => edit(c => { c.sleep.off_secs = +v; })} />
        <Select label="Going off" value={cfg.sleep.off_anim} options={[['crt', 'Old TV'], ['fade', 'Fade']]} onChange={v => edit(c => { c.sleep.off_anim = v; })} />
        <button className="btn" disabled={!st.keyboard.connected} onClick={() => invoke('preview_off')}>Preview off and wake</button>
        <h2>App</h2>
        <Toggle label="Start with Windows" hint="In the tray" value={auto} onChange={v => invoke('set_autostart', { on: v }).then(() => setAuto(v)).catch(fail)} />
        <Toggle label="Always start in the tray" value={cfg.start_hidden} onChange={v => edit(c => { c.start_hidden = v; })} />
        <div className="inline"><button className="btn" onClick={() => invoke('open_folder').catch(fail)}><FolderOpen size={14} /> Settings folder</button><button className="btn" onClick={() => invoke('reconnect')}><RefreshCw size={14} /> Reconnect devices</button><button className="btn" onClick={() => invoke('quit')}><Power size={14} /> Quit</button></div>
        <p className="hint">Closing the window keeps everything running in the tray. Quitting hands the devices back to their own memory.</p>
      </section>
      <section><h2>Activity</h2><pre className="log" tabIndex={0}>{logs.join('\n') || 'Nothing yet.'}</pre></section>
    </div>
  );
}
