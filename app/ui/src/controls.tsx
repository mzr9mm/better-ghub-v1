import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Circle, CircleDot, Keyboard as KeyIcon, Play, Search, Square, X, type LucideIcon } from 'lucide-react';
import { codeToId, describe, hex, invoke, keyName, unhex, type Action, type Boot, type Profile, type Rgb, type Step } from './api';
import { GESTURES, quickName } from './quick';
import { ALL, isItem, tabOf, type ATab, type Group, type Item } from './assign';

export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={'row toggle' + (disabled ? ' off' : '')}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <span className="sw"><input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={e => onChange(e.target.checked)} /><em aria-hidden>{value ? 'On' : 'Off'}</em></span>
    </label>
  );
}
export function Card({ title, icon: I, note, children, className = '' }: { title?: string; icon?: LucideIcon; note?: string; children: ReactNode; className?: string }) {
  return <section className={'card ' + className}>{title && <header>{I && <I size={18} />}<h2>{title}</h2>{note && <p>{note}</p>}</header>}{children}</section>;
}
export function Slider({ label, value, min, max, step = 1, unit = '', onChange, disabled }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className={'slider' + (disabled ? ' off' : '')}>
      <span><b>{label}</b><output>{value}{unit}</output></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={e => onChange(+e.target.value)} />
    </label>
  );
}
/** The connected mouse's DPI range; App keeps it current. */
export const mouseDpi = { range: [200, 4000, 50] as [number, number, number] };
const NOTCHES = [400, 800, 1000, 1200, 1600, 2000, 2400, 3200, 4000, 6400, 8000, 12000, 16000, 25600];
export function snapDpi(v: number, [lo, hi, step]: [number, number, number] = mouseDpi.range) {
  return Math.min(hi, lo + Math.round((Math.min(hi, Math.max(lo, v)) - lo) / step) * step);
}
/** DPI slider: notches at the usual values that pull the thumb while dragging, any step in between
 *  with the arrow keys or the number box. */
export function DpiSlider({ label, value, onChange, range = mouseDpi.range }: { label: string; value: number; onChange: (v: number) => void; range?: [number, number, number] }) {
  const [lo, hi, step] = range;
  const drag = useRef(false);
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const notches = [lo, ...NOTCHES.filter(n => n > lo && n < hi), hi];
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;
  // Pull to a notch within 1.5 % of the track, but never further than two steps.
  const pull = Math.max(step, Math.min(2 * step, (hi - lo) * 0.015));
  const labelled = notches.filter((n, i) => i === 0 || i === notches.length - 1 || notches.slice(0, i).every(p => pos(n) - pos(p) >= 9) && pos(hi) - pos(n) >= 9);
  const commit = () => { const n = parseInt(text, 10); if (Number.isFinite(n)) { const v = snapDpi(n, range); onChange(v); setText(String(v)); } else setText(String(value)); };
  return (
    <label className="slider dpi">
      <span><b>{label}</b><span className="dpi-num"><input inputMode="numeric" aria-label={label + ' value'} value={text} onChange={e => setText(e.target.value.replace(/\D/g, ''))} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} /> DPI</span></span>
      <input type="range" min={lo} max={hi} step={step} value={value} style={{ '--p': `${pos(value)}%` } as React.CSSProperties}
        onPointerDown={() => { drag.current = true; }} onPointerUp={() => { drag.current = false; }} onBlur={() => { drag.current = false; }}
        onChange={e => { let v = +e.target.value; if (drag.current) { const n = notches.find(n => Math.abs(n - v) <= pull); if (n !== undefined) v = n; } onChange(v); }} />
      <div className="notches" aria-hidden="true">
        {notches.map(n => <i key={n} className={n === value ? 'on' : ''} style={{ left: `${pos(n)}%` }} />)}
      </div>
      <div className="notch-labels">
        {labelled.map(n => <button type="button" key={n} className={n === value ? 'on' : ''} style={{ left: `${pos(n)}%` }} onClick={e => { e.preventDefault(); onChange(n); }}>{n}</button>)}
      </div>
    </label>
  );
}
export function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <label className="field"><b>{label}</b><select value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
}
export function Color({ label, value, onChange }: { label: string; value: Rgb; onChange: (c: Rgb) => void }) {
  return <label className="color"><input type="color" value={hex(value)} onChange={e => onChange(unhex(e.target.value))} /><b>{label}</b><code>{hex(value)}</code></label>;
}
export function Segments<T extends string>({ value, options, onChange, label, wide }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; wide?: boolean }) {
  return <div className={'segments' + (wide ? ' wide' : '')} role="radiogroup" aria-label={label}>{options.map(([v, n]) => <button key={v} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{n}</button>)}</div>;
}
/** Two-step confirmation without a modal. */
export function Confirm({ children, ask, onYes, className = 'btn', disabled }: { children: ReactNode; ask: string; onYes: () => void; className?: string; disabled?: boolean }) {
  const [armed, set] = useState(false);
  useEffect(() => { if (armed) { const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t); } }, [armed]);
  return armed
    ? <span className="confirm"><span>{ask}</span><button className="btn danger" onClick={() => { set(false); onYes(); }}>Yes</button><button className="btn" onClick={() => set(false)}>Cancel</button></span>
    : <button className={className} disabled={disabled} onClick={() => set(true)}>{children}</button>;
}

export function KeyCapture({ keys, extra, onChange }: { keys: string[]; extra: [string, string][]; onChange: (k: string[]) => void }) {
  const [on, set] = useState(false);
  const got = useRef<string[]>([]);
  useEffect(() => {
    if (!on) return;
    got.current = [];
    const held = new Set<string>();
    const down = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      const id = codeToId(e.code);
      if (!id) return;
      // AltGr arrives as Ctrl+Alt; keep only the key that was pressed.
      if (id === 'ralt') got.current = got.current.filter(k => k !== 'lctrl');
      held.add(id);
      if (!got.current.includes(id)) got.current = [...got.current, id];
    };
    const up = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      const id = codeToId(e.code);
      if (id) held.delete(id);
      if (id === 'prtsc' && !got.current.includes(id)) got.current = [...got.current, id];
      if (!held.size && got.current.length) { onChange(got.current); set(false); }
    };
    const blur = () => set(false);
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', blur); };
  }, [on]);
  return (
    <div className="capture">
      <button className={'capbox' + (on ? ' on' : '')} onClick={() => set(!on)}>
        {on ? <em>Press the keys, then let go</em> : keys.length ? keys.map((k, i) => <kbd key={i}>{keyName(k)}</kbd>) : <em><KeyIcon size={15} /> Click, then press keys</em>}
      </button>
      <div className="inline">
        <select aria-label="Add a key" value="" onChange={e => onChange([...keys, e.target.value])}>
          <option value="" disabled>Add a key…</option>
          {['lctrl', 'lshift', 'lalt', 'lwin', 'ralt'].map(k => <option key={k} value={k}>{keyName(k)}</option>)}
          {extra.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        {keys.length > 0 && <button className="btn" onClick={() => onChange([])}>Clear</button>}
      </div>
    </div>
  );
}

function MacroEditor({ a, onChange }: { a: Extract<Action, { type: 'macro' }>; onChange: (a: Action) => void }) {
  const [rec, setRec] = useState(false);
  const recRef = useRef(false);
  const toggle = async () => {
    if (rec) {
      recRef.current = false; setRec(false);
      const steps = await invoke<Step[]>('record_stop');
      if (steps.length) onChange({ ...a, steps });
    } else { await invoke('record_start'); recRef.current = true; setRec(true); }
  };
  useEffect(() => () => { if (recRef.current) invoke('record_stop'); }, []);
  const put = (i: number, s: Step) => onChange({ ...a, steps: a.steps.map((x, j) => (j === i ? s : x)) });
  return (
    <>
      <div className="inline">
        <button className={'btn' + (rec ? ' danger' : ' primary')} onClick={toggle}>{rec ? <><Square size={14} /> Stop</> : <><Circle size={14} /> Record</>}</button>
        <select aria-label="Repeat" value={a.repeat} onChange={e => onChange({ ...a, repeat: e.target.value as 'once' })}>
          <option value="once">Play once</option><option value="hold">Repeat while held</option><option value="toggle">Repeat until pressed again</option>
        </select>
      </div>
      {rec && <p className="hint">Type on the keyboard now. Keys reach the focused window too.</p>}
      {a.steps.length > 0 && (
        <ol className="steps">
          {a.steps.map((s, i) => (
            <li key={i}>
              {s.t === 'delay' ? <><span>Wait</span><input type="number" min={0} max={60000} value={s.ms} onChange={e => put(i, { t: 'delay', ms: Math.max(0, +e.target.value) })} /><span>ms</span></>
                : s.t === 'text' ? <><span>Type</span><input value={s.text} onChange={e => put(i, { t: 'text', text: e.target.value })} /></>
                  : <><span>{s.t === 'down' ? 'Press' : 'Release'}</span><kbd>{keyName(s.key)}</kbd></>}
              <button className="icon" aria-label="Remove step" onClick={() => onChange({ ...a, steps: a.steps.filter((_, j) => j !== i) })}><X size={13} /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="inline">
        <button className="btn" onClick={() => onChange({ ...a, steps: [...a.steps, { t: 'delay', ms: 50 }] })}>Add wait</button>
        <button className="btn" onClick={() => onChange({ ...a, steps: [...a.steps, { t: 'text', text: '' }] })}>Add text</button>
        {a.steps.some(s => s.t === 'delay') && <button className="btn" onClick={() => onChange({ ...a, steps: a.steps.filter(s => s.t !== 'delay') })}>Drop waits</button>}
      </div>
    </>
  );
}

const keysOf = (...keys: string[]): Action => ({ type: 'keys', keys });
const FRESH: Record<string, () => Action> = {
  default: () => ({ type: 'default' }), disabled: () => ({ type: 'disabled' }), keys: () => keysOf(), macro: () => ({ type: 'macro', steps: [], repeat: 'once' }), text: () => ({ type: 'text', text: '' }),
  launch: () => ({ type: 'launch', target: '', args: '' }), command: () => ({ type: 'command', command: '' }), mouse: () => ({ type: 'mouse', button: 'middle' }), profile: () => ({ type: 'profile', id: 'default' }),
  bank: () => ({ type: 'bank', bank: 0 }), dpiCycle: () => ({ type: 'dpiCycle', steps: [800, 1300, 2000] }), dpiShift: () => ({ type: 'dpiShift', dpi: 400 }), wheelMode: () => ({ type: 'wheelMode' }), lightsToggle: () => ({ type: 'lightsToggle' }), gameMode: () => ({ type: 'gameMode' }),
  gesture: () => ({ type: 'gesture', tap: keysOf('lwin', 'tab'), up: keysOf('lwin', 'up'), down: keysOf('lwin', 'd'), left: keysOf('lctrl', 'lwin', 'left'), right: keysOf('lctrl', 'lwin', 'right') }),
};

const TABS: [ATab, string][] = [['commands', 'Commands'], ['keys', 'Keys'], ['macros', 'Macros']];
const shortcut = (a: Action) => (a.type === 'keys' ? a.keys.map(keyName).join(' + ') : '');

/** Assignments: one search over everything, three lists (commands, keys, macros), the pick's details below. */
export function ActionEditor({ value, onChange, boot, profiles, kind, nested, dir, onDir }: { value: Action; onChange: (a: Action) => void; boot: Boot; profiles: Profile[]; kind: 'gkey' | 'key' | 'button' | 'gesture' | 'wheel'; nested?: boolean; /** Gesture direction, when the page shows it elsewhere. */ dir?: GDir; onDir?: (d: GDir) => void }) {
  const a = value;
  const [tab, setTab] = useState<ATab>(() => tabOf(a));
  const [q, setQ] = useState('');
  // Groups start folded, except the one holding what is assigned now.
  const [open, setOpen] = useState<string[]>(() => ALL.filter(g => g.items.some(i => isItem(i, a))).map(g => g.name).slice(0, 1));
  const t = q.trim().toLowerCase();
  const pick = (x: Action) => onChange(structuredClone(x));
  const canDisable = kind === 'key' || kind === 'button' || kind === 'gesture';
  const gestureSet = kind === 'gesture' && !nested;
  const row = (it: Item, key: string) => {
    const on = isItem(it, a);
    return (
      <button key={key} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { if (!on) pick(it.a); }}>
        <span>{it.name}</span><kbd>{shortcut(it.a)}</kbd>
      </button>
    );
  };
  const groups = (list: Group[]) => {
    const shown = list.map(g => ({ ...g, items: g.items.filter(i => !t || (i.name + ' ' + (i.find ?? '') + ' ' + g.name + ' ' + shortcut(i.a)).toLowerCase().includes(t)) })).filter(g => g.items.length);
    return shown.map(g => {
      const closed = !t && !open.includes(g.name);
      const here = g.items.some(i => isItem(i, a));
      return (
        <div key={g.name} className="agroup">
          <button className={'ghead' + (here ? ' here' : '')} aria-expanded={!closed} onClick={() => setOpen(s => closed ? [...s, g.name] : s.filter(x => x !== g.name))}>
            <ChevronDown size={14} /><span>{g.name}</span><small>{g.items.length}</small>
          </button>
          {!closed && <>{g.note && <p className="hint">{g.note}</p>}<div role="radiogroup" aria-label={g.name}>{g.items.map((it, i) => row(it, g.name + i))}</div></>}
        </div>
      );
    });
  };
  const keys = [...boot.layout.filter(k => k.scan !== 0).map(k => k.id), ...boot.extra.map(e => e[0])];
  const keyItems: Item[] = keys.filter(k => !t || keyName(k).toLowerCase().includes(t) || k.includes(t)).map(k => ({ name: keyName(k), a: { type: 'keys', keys: [k] } }));
  return (
    <div className={'editor assign' + (nested ? ' nested' : '')}>
      {gestureSet && (
        <select className="kind" aria-label="Gesture set" value={a.type === 'gesture' ? quickName(a) ?? 'custom' : 'none'} onChange={e => {
          const g = GESTURES.find(x => x.name === e.target.value);
          if (g) onChange(structuredClone(g.a)); else if (e.target.value === 'custom' && a.type !== 'gesture') onChange(FRESH.gesture()); else if (e.target.value === 'none') onChange({ type: 'default' });
        }}>
          <option value="none">No gestures (a plain button)</option>
          <optgroup label="Gesture sets">{GESTURES.map(g => <option key={g.name} value={g.name}>{g.name}</option>)}</optgroup>
          <option value="custom">Custom gestures</option>
        </select>
      )}
      {a.type === 'gesture' ? <GestureEditor a={a} onChange={onChange} boot={boot} profiles={profiles} dir={dir} onDir={onDir} /> : <>
        <div className="assign-now">
          <span><small>Assigned</small><b>{a.type === 'default' ? (kind === 'gkey' ? 'Nothing' : 'Default') : describe(a, profiles)}</b></span>
          {a.type !== 'default' && <button className="btn" onClick={() => onChange({ type: 'default' })}>{kind === 'gkey' ? 'Clear' : 'Default'}</button>}
          {canDisable && a.type !== 'disabled' && <button className="btn" onClick={() => onChange({ type: 'disabled' })}>Disable</button>}
        </div>
        <label className="asearch"><Search size={15} aria-hidden /><input type="search" placeholder="Search commands, keys and macros" aria-label="Search all lists" value={q} onChange={e => setQ(e.target.value)} />{q && <button className="icon" aria-label="Clear search" onClick={() => setQ('')}><X size={14} /></button>}</label>
        {!t && <nav className="atabs" role="tablist" aria-label="Lists">{TABS.map(([v, n]) => <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>{n}</button>)}</nav>}
        <div className="alist">
          {t ? (() => {
            // Searching covers all three lists at once.
            const cmd = groups(ALL), macro = 'macro record text type'.includes(t) || 'macro'.startsWith(t);
            return (!cmd.length && !keyItems.length && !macro) ? <p className="hint">Nothing matches “{q.trim()}”.</p> : <>
              {cmd}
              {keyItems.length > 0 && <div className="agroup"><b className="ghead static"><span>Keys</span><small>{keyItems.length}</small></b><div role="radiogroup" aria-label="Keys">{keyItems.map((it, i) => row(it, 'k' + i))}</div></div>}
              {macro && <div className="agroup"><b className="ghead static"><span>Macros</span></b><div className="inline"><button className="btn" onClick={() => { onChange(FRESH.macro()); setQ(''); setTab('macros'); }}><Circle size={14} /> New macro</button><button className="btn" onClick={() => { onChange(FRESH.text()); setQ(''); setTab('macros'); }}>Type a text</button></div></div>}
            </>;
          })() : <>
            {tab === 'commands' && groups(ALL)}
            {tab === 'keys' && <>
              <div className="agroup"><b className="ghead static"><span>Shortcut</span></b><KeyCapture keys={a.type === 'keys' ? a.keys : []} extra={boot.extra} onChange={k => onChange({ type: 'keys', keys: k })} /></div>
              <div className="agroup"><b className="ghead static"><span>One key</span></b><div role="radiogroup" aria-label="Keys">{keyItems.map((it, i) => row(it, 'k' + i))}</div></div>
            </>}
            {tab === 'macros' && <div className="agroup">
              {a.type === 'macro' ? <MacroEditor a={a} onChange={onChange} /> : <button className="btn primary" onClick={() => onChange(FRESH.macro())}><Circle size={14} /> New macro</button>}
              {a.type === 'text' ? <textarea rows={3} aria-label="Text" placeholder="Text to type" value={a.text} onChange={e => onChange({ ...a, text: e.target.value })} /> : <button className="btn" onClick={() => onChange(FRESH.text())}>Type a text</button>}
              <p className="hint">A macro plays keys with their timing. Record it from the keyboard, then trim the waits.</p>
            </div>}
          </>}
        </div>
        {a.type === 'launch' && <div className="adetail"><input aria-label="Target" placeholder="C:\path\app.exe, file or https://…" value={a.target} onChange={e => onChange({ ...a, target: e.target.value })} /><input aria-label="Arguments" placeholder="Arguments (optional)" value={a.args} onChange={e => onChange({ ...a, args: e.target.value })} /></div>}
        {a.type === 'command' && <div className="adetail"><textarea rows={3} aria-label="Command" className="mono" placeholder="Get-Date | Set-Clipboard" value={a.command} onChange={e => onChange({ ...a, command: e.target.value })} /></div>}
        {a.type === 'profile' && <div className="adetail"><select aria-label="Profile" value={a.id} onChange={e => onChange({ ...a, id: e.target.value })}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
        {a.type === 'bank' && <div className="adetail"><select aria-label="Bank" value={a.bank} onChange={e => onChange({ ...a, bank: +e.target.value })}>{[0, 1, 2].map(b => <option key={b} value={b}>M{b + 1}</option>)}</select></div>}
        {a.type === 'dpiCycle' && <div className="adetail"><DpiList steps={a.steps} onChange={steps => onChange({ ...a, steps })} /></div>}
        {a.type === 'dpiShift' && <div className="adetail"><DpiSlider label="While held" value={a.dpi} onChange={dpi => onChange({ ...a, dpi })} /></div>}
        {!nested && !['default', 'disabled'].includes(a.type) && <TestButton a={a} />}
      </>}
    </div>
  );
}

const DIRS: ['up' | 'down' | 'left' | 'right' | 'tap', string, LucideIcon][] = [['up', 'Up', ArrowUp], ['down', 'Down', ArrowDown], ['left', 'Left', ArrowLeft], ['right', 'Right', ArrowRight], ['tap', 'Click', CircleDot]];
type GDir = (typeof DIRS)[number][0];
function GestureEditor({ a, onChange, boot, profiles, dir: outer, onDir }: { a: Extract<Action, { type: 'gesture' }>; onChange: (a: Action) => void; boot: Boot; profiles: Profile[]; dir?: GDir; onDir?: (d: GDir) => void }) {
  const [own, setOwn] = useState<GDir>('up');
  const dir = outer ?? own, set = onDir ?? setOwn;
  return (
    <>
      <div className="dirs" role="radiogroup" aria-label="Direction">
        {DIRS.map(([d, n, I]) => <button key={d} role="radio" aria-checked={d === dir} className={d === dir ? 'on' : ''} onClick={() => set(d)}><I size={17} /><span>{n}<small>{describe(a[d], profiles)}</small></span>{d === dir && <Check size={15} />}</button>)}
      </div>
      <p className="hint">{dir === 'tap' ? 'Pressing the button without moving.' : `Holding the button and moving the mouse ${dir}.`}</p>
      <ActionEditor key={dir} nested kind="gesture" boot={boot} profiles={profiles} value={a[dir]} onChange={v => onChange({ ...a, [dir]: v })} />
    </>
  );
}
function DpiList({ steps, onChange }: { steps: number[]; onChange: (s: number[]) => void }) {
  const [t, set] = useState(steps.join(', '));
  const [lo, hi] = mouseDpi.range;
  const commit = () => { const v = t.split(/[\s,;]+/).map(Number).filter(n => n >= lo && n <= hi).map(n => snapDpi(n)); if (v.length) onChange(v); set((v.length ? v : steps).join(', ')); };
  return <label className="field"><b>Steps ({lo} to {hi})</b><input value={t} onChange={e => set(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} /></label>;
}
function TestButton({ a }: { a: Action }) {
  const [n, set] = useState(0);
  useEffect(() => { if (n === 0) return; const t = setTimeout(() => { if (n === 1) invoke('test_action', { action: a }); set(n - 1); }, 1000); return () => clearTimeout(t); }, [n]);
  return <button className="btn" disabled={n > 0} onClick={() => set(3)}><Play size={14} /> {n ? `Runs in ${n}…` : 'Test in 3 seconds'}</button>;
}
