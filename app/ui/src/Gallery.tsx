import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCopy, Eye, Pencil, Star, Trash2 } from 'lucide-react';
import { invoke, type Boot, type Config, type Key, type Lighting, type Rgb } from './api';

/** id, name, how many colours it uses, its own colours. */
export const EFFECTS: [string, string, 0 | 1 | 2, Rgb, Rgb][] = [
  ['shockwave', 'Shockwave', 2, [0, 215, 255], [40, 0, 110]], ['water', 'Water', 2, [0, 200, 255], [0, 30, 120]], ['lightning', 'Lightning', 2, [120, 150, 255], [30, 0, 90]],
  ['fireworks', 'Fireworks', 2, [255, 190, 90], [0, 0, 40]], ['gravity', 'Gravity well', 2, [170, 120, 255], [20, 10, 80]], ['heat', 'Heat map', 1, [0, 0, 0], [0, 60, 160]],
  ['comet', 'Comet', 2, [255, 160, 60], [20, 10, 60]], ['energy', 'Typing energy', 2, [120, 255, 60], [0, 40, 90]], ['ripple', 'Ripple', 2, [255, 255, 255], [0, 110, 255]], ['reactive', 'Key flash', 2, [0, 255, 200], [0, 30, 90]],
  ['nebula', 'Nebula', 2, [0, 150, 255], [130, 30, 220]], ['aurora', 'Aurora', 0, [0, 200, 255], [255, 60, 40]], ['plasma', 'Plasma', 2, [255, 0, 130], [0, 120, 255]], ['rain', 'Code rain', 1, [0, 255, 70], [0, 0, 0]],
  ['ember', 'Embers', 0, [255, 90, 0], [0, 0, 0]], ['starlight', 'Starlight', 2, [255, 255, 255], [20, 40, 140]], ['breathing', 'Breathing', 2, [0, 215, 255], [0, 10, 60]], ['scanner', 'Scanner', 2, [255, 0, 0], [60, 0, 0]],
  ['wave', 'Rainbow wave', 0, [0, 0, 0], [0, 0, 0]], ['cycle', 'Colour cycle', 0, [0, 0, 0], [0, 0, 0]],
];
/** Effects that answer key presses, usable as a layer over anything. */
export const LAYERS = ['shockwave', 'water', 'lightning', 'fireworks', 'gravity', 'heat', 'comet', 'energy', 'ripple', 'reactive'];
/** The heat map has fixed hot colours, so its one colour is the resting one. */
export const soleColour = (id: string): 'a' | 'b' => (id === 'heat' ? 'b' : 'a');
const effectName = (id: string) => EFFECTS.find(e => e[0] === id)?.[1] ?? id;

type Kind = 'static' | 'animated' | 'reactive' | 'mine';
interface Item { id: string; name: string; kind: Kind; look: Lighting; mine?: number }

const MIXES: [string, string, string, string, Rgb, Rgb, number][] = [
  ['impact', 'Cosmic impact', 'nebula', 'shockwave', [0, 170, 255], [150, 30, 220], 35], ['nightflight', 'Night flight', 'aurora', 'comet', [255, 240, 200], [0, 0, 0], 30],
  ['forge', 'Forge', 'ember', 'lightning', [255, 210, 120], [0, 0, 0], 45], ['celebration', 'Celebration', 'starlight', 'fireworks', [255, 200, 120], [30, 20, 120], 40], ['tidepool', 'Tide pool', 'plasma', 'water', [0, 220, 190], [0, 60, 180], 25],
];

export function items(boot: Boot, cfg: Config): Item[] {
  const blank: Lighting = { mode: 'effect', keys: {}, effect: 'aurora', speed: 45, a: [0, 200, 255], b: [255, 60, 40], overlay: null, game: null };
  return [
    ...cfg.presets.map((p, i): Item => ({ id: 'my:' + p.name, name: p.name, kind: 'mine', mine: i, look: p.lighting ?? { ...blank, mode: 'keys', keys: p.keys } })),
    ...MIXES.map(([id, name, effect, overlay, a, b, speed]): Item => ({ id, name, kind: 'reactive', look: { ...blank, effect, overlay, a, b, speed } })),
    ...EFFECTS.map(([id, name, , a, b]): Item => ({ id, name, kind: LAYERS.includes(id) ? 'reactive' : 'animated', look: { ...blank, effect: id, a, b } })),
    ...boot.presets.map((p): Item => ({ id: 'c:' + p.id, name: p.name, kind: 'static', look: { ...blank, mode: 'keys', keys: p.keys } })),
  ];
}

// ---- animated thumbnails -------------------------------------------------------------------
// One timer draws every thumbnail that is on screen, so the gallery costs nothing while scrolled away.

const FRAMES = 40;
const cache = new Map<string, Promise<number[]>>();
function loop(l: Lighting): Promise<number[]> {
  const key = JSON.stringify(l);
  let p = cache.get(key);
  if (!p) { p = invoke<number[]>('loop_frames', { lighting: l }); cache.set(key, p); p.catch(() => cache.delete(key)); }
  return p;
}
const drawers = new Set<(n: number) => void>();
let clock = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)');
function join(d: (n: number) => void) {
  drawers.add(d);
  d(still.matches ? 12 : Math.floor(performance.now() / 100) % FRAMES);
  if (!clock) clock = window.setInterval(() => { if (!document.hidden && !still.matches) { const n = Math.floor(performance.now() / 100) % FRAMES; drawers.forEach(f => f(n)); } }, 100);
  return () => { drawers.delete(d); if (!drawers.size) { clearInterval(clock); clock = 0; } };
}

/** A look on a small board. Still until `play`: then it runs its animation. */
function Thumb({ look, layout, play }: { look: Lighting; layout: Key[]; play: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(e => setSeen(e[0].isIntersecting), { rootMargin: '80px' }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  useEffect(() => {
    if (!seen) return;
    const el = ref.current!, g = el.getContext('2d')!, S = 13;
    const draw = (at: (i: number) => ArrayLike<number>) => {
      g.clearRect(0, 0, el.width, el.height);
      layout.forEach((k, i) => {
        const c = at(i), x = (k.x + 0.2) * S, y = (k.y + 0.35) * S, w = k.w * S, h = k.h * S;
        g.fillStyle = `rgb(${Math.max(c[0], 22)},${Math.max(c[1], 22)},${Math.max(c[2], 22)})`;
        g.beginPath();
        if (k.group === 'logo' || k.group === 'media') g.arc(x + w / 2, y + h / 2, w * 0.36, 0, 7); else g.roundRect(x + 0.9, y + 0.9, w - 1.8, h - 1.8, 2.4);
        g.fill();
      });
    };
    if (look.mode === 'keys' && !look.overlay) { draw(i => look.keys[layout[i].id] ?? [0, 0, 0]); return; }
    let leave: (() => void) | undefined, gone = false;
    loop(look).then(f => {
      if (gone) return;
      const at = (n: number) => (i: number) => f.slice((n * layout.length + i) * 3, (n * layout.length + i) * 3 + 3);
      if (play) leave = join(n => draw(at(n))); else draw(at(12));
    }).catch(() => {});
    return () => { gone = true; leave?.(); };
  }, [seen, look, layout, play]);
  return <canvas ref={ref} width={319} height={104} aria-hidden />;
}

// ---- gallery -------------------------------------------------------------------------------

export const same = (a: Lighting, b: Lighting) => a.mode === b.mode && (a.overlay ?? null) === (b.overlay ?? null) && (a.mode === 'keys' ? JSON.stringify(Object.entries(a.keys).sort()) === JSON.stringify(Object.entries(b.keys).sort()) : a.effect === b.effect && `${a.a}${a.b}` === `${b.a}${b.b}` && a.speed === b.speed);
const colour = (c: unknown): c is Rgb => Array.isArray(c) && c.length === 3 && c.every(v => Number.isInteger(v) && v >= 0 && v <= 255);

/** A preset someone shared, checked before it gets near the settings. */
function readShared(text: string, layout: Key[]): { name: string; lighting: Lighting } | null {
  try {
    const { name, lighting: l } = JSON.parse(text);
    if (typeof name !== 'string' || !name.trim() || !l || !['keys', 'effect'].includes(l.mode) || !EFFECTS.some(e => e[0] === l.effect) || !colour(l.a) || !colour(l.b) || !Number.isInteger(l.speed) || l.speed < 1 || l.speed > 100) return null;
    const keys: Record<string, Rgb> = {};
    for (const k of layout) if (colour(l.keys?.[k.id])) keys[k.id] = l.keys[k.id];
    return { name: name.trim().slice(0, 40), lighting: { mode: l.mode, keys, effect: l.effect, speed: l.speed, a: l.a, b: l.b, overlay: LAYERS.includes(l.overlay) ? l.overlay : null, game: null } };
  } catch { return null; }
}

export const applyLook = (x: Lighting, v: Lighting) => { const { mode, keys, game: _, ...rest } = v; Object.assign(x, rest, { mode }); if (mode === 'keys') x.keys = { ...keys }; };

const ROWS: [Kind | 'fav', string][] = [['mine', 'Mine'], ['fav', 'Starred'], ['reactive', 'Reacts to typing'], ['animated', 'Animated'], ['static', 'Colours']];
export function Gallery({ boot, cfg, current, onApply, edit, fail }: { boot: Boot; cfg: Config; current: Lighting; onApply: (l: Lighting) => void; edit: (f: (c: Config) => void) => void; fail: (e: unknown) => void }) {
  const [hot, setHot] = useState('');
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<number | null>(null);
  const [shared, setShared] = useState<string | null>(null);
  const all = useMemo(() => items(boot, cfg), [boot, cfg.presets]);
  const free = (n: string, skip?: number) => { let x = n, k = 2; while (cfg.presets.some((p, i) => i !== skip && p.name === x)) x = `${n} ${k++}`; return x; };
  const save = (n: string, l: Lighting) => edit(c => { c.presets.unshift({ name: free(n), keys: l.keys, lighting: { ...l, game: null } }); });
  const trying = useRef(false);
  const stop = () => { if (trying.current) { trying.current = false; invoke('try_light', { lighting: null }); } };
  useEffect(() => { window.addEventListener('pointerup', stop); window.addEventListener('blur', stop); return () => { stop(); window.removeEventListener('pointerup', stop); window.removeEventListener('blur', stop); }; }, []);
  const start = (l: Lighting) => { trying.current = true; invoke('try_light', { lighting: l }).catch(fail); };
  const rename = (i: number, n: string) => { const was = cfg.presets[i].name, now = free(n.trim() || was, i); edit(c => { c.presets[i].name = now; c.favorites = c.favorites.map(f => (f === 'my:' + was ? 'my:' + now : f)); }); setRenaming(null); };

  return (
    <section className="gallery">
      <div className="galhead">
        <h2>Presets</h2>
        <form className="inline" onSubmit={e => { e.preventDefault(); if (name.trim()) { save(name.trim(), current); setName(''); } }}>
          <input aria-label="Preset name" placeholder="Name this look" maxLength={40} value={name} onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || !['keys', 'effect'].includes(current.mode)}>Save</button>
          <button type="button" className="btn" aria-expanded={shared !== null} onClick={() => setShared(shared === null ? '' : null)}>Import</button>
        </form>
      </div>
      {shared !== null && (
        <form className="inline" onSubmit={e => { e.preventDefault(); const p = readShared(shared, boot.layout); if (p) { save(p.name, p.lighting); setShared(null); } else fail('That is not a preset code.'); }}>
          <input aria-label="Preset code" placeholder="Paste a preset code" value={shared} onChange={e => setShared(e.target.value)} /><button className="btn primary" disabled={!shared.trim()}>Add</button>
        </form>
      )}
      {ROWS.map(([kind, title]) => {
        const list = all.filter(i => (kind === 'fav' ? cfg.favorites.includes(i.id) : i.kind === kind));
        if (!list.length && kind !== 'mine') return null;
        return (
          <div key={kind} className="prow">
            <h3>{title}<small>{list.length}</small></h3>
            <div className="strip">
              {list.map(it => {
                const on = same(it.look, current), fav = cfg.favorites.includes(it.id);
                return (
                  <div key={it.id} className={'look' + (on ? ' on' : '')} onPointerEnter={() => setHot(kind + it.id)} onPointerLeave={() => setHot(h => (h === kind + it.id ? '' : h))} onFocus={() => setHot(kind + it.id)}>
                    <button className="pick" aria-pressed={on} aria-label={it.name} onClick={() => onApply(it.look)}><Thumb look={it.look} layout={boot.layout} play={hot === kind + it.id} /></button>
                    <div className="cap-row">
                      {renaming === it.mine && it.mine !== undefined
                        ? <input autoFocus aria-label="New name" defaultValue={it.name} maxLength={40} onBlur={e => rename(it.mine!, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }} />
                        : <span><b>{it.name}</b>{it.look.overlay && <small>{effectName(it.look.overlay)} on press</small>}</span>}
                      <span className="tools">
                        <button className="icon" title="Hold to try on the keyboard" aria-label={`Hold to try ${it.name}`} onPointerDown={e => { if (e.button === 0) start(it.look); }} onKeyDown={e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) start(it.look); }} onKeyUp={stop} onBlur={stop}><Eye size={14} /></button>
                        {it.mine !== undefined && <>
                          <button className="icon" title="Rename" aria-label={`Rename ${it.name}`} onClick={() => setRenaming(it.mine!)}><Pencil size={13} /></button>
                          <button className="icon" title="Copy code to share" aria-label={`Copy code for ${it.name}`} onClick={() => navigator.clipboard.writeText(JSON.stringify({ name: it.name, lighting: it.look })).catch(fail)}><ClipboardCopy size={13} /></button>
                          <button className="icon" title="Delete" aria-label={`Delete ${it.name}`} onClick={() => edit(c => { c.presets.splice(it.mine!, 1); c.favorites = c.favorites.filter(f => f !== it.id); })}><Trash2 size={13} /></button>
                        </>}
                        <button className={'icon star' + (fav ? ' on' : '')} aria-pressed={fav} title={fav ? 'Remove star' : 'Star'} aria-label={`Star ${it.name}`} onClick={() => edit(c => { c.favorites = fav ? c.favorites.filter(f => f !== it.id) : [...c.favorites, it.id]; })}><Star size={14} fill={fav ? 'currentColor' : 'none'} /></button>
                      </span>
                    </div>
                  </div>
                );
              })}
              {!list.length && <p className="hint">Make a preset on the Lighting page, or save the look you have on now.</p>}
            </div>
          </div>
        );
      })}
    </section>
  );
}
