import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Circle, CircleDot, Keyboard as KeyIcon, Play, Square, X, type LucideIcon } from 'lucide-react';
import { codeToId, describe, hex, invoke, keyName, unhex, type Action, type Boot, type Profile, type Rgb, type Step } from './api';
import { GESTURES, QUICK, quickName } from './quick';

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
  bank: () => ({ type: 'bank', bank: 0 }), dpiCycle: () => ({ type: 'dpiCycle', steps: [800, 1300, 2000] }), dpiShift: () => ({ type: 'dpiShift', dpi: 400 }), wheelMode: () => ({ type: 'wheelMode' }), lightsToggle: () => ({ type: 'lightsToggle' }),
  gesture: () => ({ type: 'gesture', tap: keysOf('lwin', 'tab'), up: keysOf('lwin', 'up'), down: keysOf('lwin', 'd'), left: keysOf('lctrl', 'lwin', 'left'), right: keysOf('lctrl', 'lwin', 'right') }),
};

export function ActionEditor({ value, onChange, boot, profiles, kind, nested }: { value: Action; onChange: (a: Action) => void; boot: Boot; profiles: Profile[]; kind: 'gkey' | 'key' | 'button' | 'gesture' | 'wheel'; nested?: boolean }) {
  const groups: [string, [string, string][]][] = [
    ['Control', [['default', kind === 'gkey' ? 'Nothing' : 'Default'], ...(kind === 'key' || kind === 'button' || kind === 'gesture' ? [['disabled', 'Disabled'] as [string, string]] : []), ...(kind === 'gesture' && !nested ? [['gesture', 'Gestures'] as [string, string]] : [])]],
    ['Input', [['keys', 'Keys or shortcut'], ['macro', 'Macro'], ['text', 'Type text'], ['mouse', 'Mouse button']]],
    ['System', [['launch', 'Open app, file or link'], ['command', 'PowerShell command']]],
    ['Devices', [['profile', 'Switch profile'], ['bank', 'Switch M bank'], ['dpiCycle', 'Cycle DPI'], ...(nested || kind === 'wheel' ? [] : [['dpiShift', 'DPI while held'] as [string, string]]), ['wheelMode', 'Ratchet / free spin'], ['lightsToggle', 'Lights on / off']]],
  ];
  const a = value;
  const quick = kind !== 'wheel' && a.type !== 'gesture';
  return (
    <div className="editor">
      {quick && <QuickPicker value={a} onChange={onChange} nested={nested} />}
      {kind === 'gesture' && !nested && (
        <select className="kind" aria-label="Gesture set" value={a.type === 'gesture' ? quickName(a) ?? 'custom' : 'none'} onChange={e => {
          const g = GESTURES.find(x => x.name === e.target.value);
          if (g) onChange(structuredClone(g.a)); else if (e.target.value === 'custom' && a.type !== 'gesture') onChange(FRESH.gesture()); else if (e.target.value === 'none') onChange({ type: 'default' });
        }}>
          <option value="none">No gestures (a plain button)</option>
          <optgroup label="Gesture sets">{GESTURES.map(g => <option key={g.name} value={g.name}>{g.name}</option>)}</optgroup>
          <option value="custom">Custom gestures</option>
        </select>
      )}
      {quick && <b className="sub-title">Or build your own</b>}
      {a.type !== 'gesture' && <select className="kind" aria-label="Action" value={a.type} onChange={e => onChange(FRESH[e.target.value]())}>
        {groups.map(([g, o]) => <optgroup key={g} label={g}>{o.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</optgroup>)}
      </select>}
      {a.type === 'keys' && <KeyCapture keys={a.keys} extra={boot.extra} onChange={keys => onChange({ ...a, keys })} />}
      {a.type === 'macro' && <MacroEditor a={a} onChange={onChange} />}
      {a.type === 'text' && <textarea rows={3} aria-label="Text" placeholder="Text to type" value={a.text} onChange={e => onChange({ ...a, text: e.target.value })} />}
      {a.type === 'launch' && <><input aria-label="Target" placeholder="C:\path\app.exe, file or https://…" value={a.target} onChange={e => onChange({ ...a, target: e.target.value })} /><input aria-label="Arguments" placeholder="Arguments (optional)" value={a.args} onChange={e => onChange({ ...a, args: e.target.value })} /></>}
      {a.type === 'command' && <textarea rows={3} aria-label="Command" className="mono" placeholder="Get-Date | Set-Clipboard" value={a.command} onChange={e => onChange({ ...a, command: e.target.value })} />}
      {a.type === 'mouse' && <select aria-label="Button" value={a.button} onChange={e => onChange({ ...a, button: e.target.value })}>{['left', 'right', 'middle', 'back', 'forward'].map(b => <option key={b} value={b}>{b[0].toUpperCase() + b.slice(1)}</option>)}</select>}
      {a.type === 'profile' && <select aria-label="Profile" value={a.id} onChange={e => onChange({ ...a, id: e.target.value })}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      {a.type === 'bank' && <select aria-label="Bank" value={a.bank} onChange={e => onChange({ ...a, bank: +e.target.value })}>{[0, 1, 2].map(b => <option key={b} value={b}>M{b + 1}</option>)}</select>}
      {a.type === 'dpiCycle' && <DpiList steps={a.steps} onChange={steps => onChange({ ...a, steps })} />}
      {a.type === 'dpiShift' && <DpiSlider label="While held" value={a.dpi} onChange={dpi => onChange({ ...a, dpi })} />}
      {a.type === 'gesture' && <GestureEditor a={a} onChange={onChange} boot={boot} profiles={profiles} />}
      {!nested && !['default', 'disabled', 'gesture'].includes(a.type) && <TestButton a={a} />}
    </div>
  );
}
/** Searchable list of ready-made actions, like the Actions panel of Options+. */
function QuickPicker({ value, onChange, nested }: { value: Action; onChange: (a: Action) => void; nested?: boolean }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const cur = quickName(value);
  const t = q.trim().toLowerCase();
  const hits = QUICK.filter(x => !t || (x.name + ' ' + (x.find ?? '') + ' ' + x.group).toLowerCase().includes(t));
  const shown = t || all ? hits : hits.filter(x => x.group === 'Recommended' || x.name === cur);
  const groups = [...new Set(shown.map(x => x.group))];
  return (
    <div className={'quick' + (nested ? ' nested' : '')}>
      <input type="search" placeholder="Search actions" aria-label="Search actions" value={q} onChange={e => setQ(e.target.value)} />
      <div className="quick-list" role="radiogroup" aria-label="Actions">
        {groups.map(g => (
          <div key={g}>
            <b>{g}</b>
            {shown.filter(x => x.group === g).map(x => (
              <button key={x.name} role="radio" aria-checked={cur === x.name} className={cur === x.name ? 'on' : ''} onClick={() => onChange(structuredClone(x.a))}>
                <i />{x.name}
              </button>
            ))}
          </div>
        ))}
        {!shown.length && <p className="hint">Nothing matches. Build it below.</p>}
      </div>
      {!t && <button className="link" onClick={() => setAll(!all)}>{all ? 'Fewer actions' : `All ${QUICK.length} actions`}</button>}
    </div>
  );
}
const DIRS: ['up' | 'down' | 'left' | 'right' | 'tap', string, LucideIcon][] = [['up', 'Up', ArrowUp], ['down', 'Down', ArrowDown], ['left', 'Left', ArrowLeft], ['right', 'Right', ArrowRight], ['tap', 'Click', CircleDot]];
function GestureEditor({ a, onChange, boot, profiles }: { a: Extract<Action, { type: 'gesture' }>; onChange: (a: Action) => void; boot: Boot; profiles: Profile[] }) {
  const [dir, set] = useState<(typeof DIRS)[number][0]>('up');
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
