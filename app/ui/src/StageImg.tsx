// The desk as pictures: every view pre-rendered in Blender (3d/work-new/31_app_plates.py, Cycles,
// lit only by a Poly Haven HDRI per theme). Nothing 3D runs here: the live parts are drawn over
// the pictures:
//   - key lighting: each key's colour, cut by the view's legend mask (legends alone, white on black,
//     rendered through the same lens), plus a soft bleed around the key;
//   - clicks and hover: key quads and a projection matrix per view (plates_geo.json), device
//     silhouettes on Home;
//   - device states: asleep (dimmed, a slow searching ring), charging (a green ring, then breathing),
//     the link (radio pulses for Lightspeed, Unifying and Bluetooth; a cable with flowing light for USB).
// It draws inside the slot of the page on screen (a portal), so it scrolls and clips with the page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Key, Rgb } from './api';
import { onFrame } from './frames';
import { stageStore, mousePoint, MOUSE_MID, kbPoint, MAT_T, type KbModel, type MouseColor, type MouseModel, type Spot, type V3 } from './Stage3D';

type Quad = [number, number][];
interface Shot { w: number; h: number; m: Record<string, number[]>; keys: Record<string, Record<string, Quad>> }
type Geo = Record<string, Shot>;

let geoP: Promise<Geo | null> | null = null;
/** The pictures' map, or null when the app was built without them. */
export function loadPlates() {
  geoP ??= fetch('plates/plates_geo.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return geoP;
}
export function usePlates() {
  const [g, set] = useState<Geo | null | undefined>(undefined);
  useEffect(() => { let live = true; loadPlates().then(x => live && set(x)); return () => { live = false; }; }, []);
  return g;
}

const KBS: KbModel[] = ['g915', 'deathstalker', 'mxkeys', 'mxmini'];
const FINISHES: MouseColor[] = ['midgrey', 'graphite', 'palegrey'];
/** The pad as it is in desk_scene_v2.blend: 15% smaller than before. */
const PAD_AT: V3 = [0.1, MAT_T, 0.07], PAD: [number, number] = [0.85, 0.425];
const LINK_TINT: Record<string, string> = { Lightspeed: '#58d2ff', Unifying: '#ffb24a', Bluetooth: '#5b86ff' };
/** Where the cable goes in (three.js world), and the way it leaves the device. */
const PORT = {
  mouse: { at: mousePoint([0, 0.0105, 0.0616]), out: mousePoint([0, 0.009, 0.11]) },
  kb: { at: kbPoint(15.2, -0.28, MAT_T + 0.0062), out: kbPoint(15.4, -1.9, MAT_T + 0.005) },
};

function project(m: number[], p: V3): [number, number] {
  const [x, y, z] = p;
  const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], W = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [(X / W + 1) / 2, (1 - Y / W) / 2];
}
/** LEDs look brighter than their numbers; the hue stays true (as on the 3D desk). */
function led(c: Rgb, k: number): string {
  const top = Math.max(...c);
  if (top < 4 || k <= 0) return '';
  const lift = Math.pow(top / 255, 0.55) * 255 / top;
  return `rgb(${Math.min(255, c[0] * lift * k) | 0} ${Math.min(255, c[1] * lift * k) | 0} ${Math.min(255, c[2] * lift * k) | 0})`;
}
function spectrumAt(x: number, now: number): Rgb {
  const h = ((x / 24 + now / 6000) % 1 + 1) % 1, f = (n: number) => { const k = (n + h * 12) % 12; return 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
const inQuad = (q: Quad, u: number, v: number) => {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const [xi, yi] = q[i], [xj, yj] = q[j];
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const area = (q: Quad) => Math.abs(q.reduce((s, [x, y], i) => { const [x2, y2] = q[(i + 1) % q.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

/** Decode a set of pictures before showing them, so a change of view never flashes empty. */
function useDecoded(urls: string[]) {
  const key = urls.join('|');
  const [shown, set] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(urls.map(u => { const i = new Image(); i.src = u; return i.decode().then(() => u, () => u); })).then(x => live && set(x));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown.join('|') === key ? shown : shown.length ? shown : [];
}

/** A small grey version of a silhouette, to tell what the pointer is over. */
const maskCache = new Map<string, Promise<{ w: number; h: number; a: Uint8ClampedArray } | null>>();
function maskOf(url: string) {
  let p = maskCache.get(url);
  if (!p) {
    p = new Promise(res => {
      const i = new Image(); i.src = url;
      i.onload = () => { const w = 480, h = Math.round(480 * i.height / i.width); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0, w, h); res({ w, h, a: g.getImageData(0, 0, w, h).data }); };
      i.onerror = () => res(null);
    });
    maskCache.set(url, p);
  }
  return p;
}

interface Props {
  geo: Geo; theme: string;
  mouseColor: MouseColor; mouseHere: boolean; kbHere: boolean; layout: Key[]; bank: number; recording: boolean; pressed: string[];
  mouseModel: MouseModel; kbModel: KbModel; kbLink: string; mouseLink: string;
  mouseCable: boolean; kbCable: boolean; mouseCharging: boolean; kbCharging: boolean;
}

export function StageImg(props: Props) {
  const cur = useSyncExternalStore(stageStore.sub, stageStore.get);
  if (!cur) return null;
  return createPortal(<Desk {...props} el={cur.el} />, cur.el);
}

function Desk(props: Props & { el: HTMLElement }) {
  const { geo, el } = props;
  const s = stageStore.get()?.scene;
  const theme = props.theme === 'light' ? 'light' : 'dark';
  // Which picture: the page's shot; the G-key view only exists for the G915.
  const kb: KbModel = KBS.includes(props.kbModel) ? props.kbModel : 'g915';
  let shotId = s?.shot ?? 'home';
  if (shotId === 'kb_g' && kb !== 'g915') shotId = 'kb_full';
  const shot = geo[shotId] ?? geo.home;
  const fin: string = props.mouseModel === 'g604' ? 'g604' : FINISHES.includes(props.mouseColor) ? props.mouseColor : 'midgrey';
  const mouseMask = props.mouseModel === 'g604' ? 'g604' : 'mouse';
  const m = shot.m[kb] ?? Object.values(shot.m)[0];
  const quads = shot.keys[kb] ?? {};
  const isHome = shotId === 'home', isMouse = shotId.startsWith('mouse'), isKb = !isHome && !isMouse;

  const layers = isHome
    ? [`plates/home_${theme}_desk.jpg`, `plates/home_${theme}_${kb}.png`, `plates/home_${theme}_mouse_${fin}.png`]
    : isMouse ? [`plates/${shotId}_${theme}_${fin}.jpg`] : [`plates/${shotId}_${theme}_${kb}.jpg`];
  const legendUrl = isMouse ? '' : `plates/${shotId}_${kb}_legends.png`;
  const shown = useDecoded(legendUrl ? [...layers, legendUrl] : layers);
  const ready = shown.length > 0;
  const [plates, legendShown] = legendUrl ? [shown.slice(0, -1), shown[shown.length - 1]] : [shown, ''];

  // Size of the slot, and the picture laid over it ("cover").
  const [box, setBox] = useState({ w: el.clientWidth, h: el.clientHeight });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [el]);
  const sc = Math.max(box.w / shot.w, box.h / shot.h);
  const fit = { x: (box.w - shot.w * sc) / 2, y: (box.h - shot.h * sc) / 2, w: shot.w * sc, h: shot.h * sc };
  const px = (uv: [number, number]): [number, number] => [fit.x + uv[0] * fit.w, fit.y + uv[1] * fit.h];
  const at = (p: V3) => px(project(m, p));

  // ---- live key lighting -------------------------------------------------------------------------
  const lightCv = useRef<HTMLCanvasElement>(null), glowCv = useRef<HTMLCanvasElement>(null);
  const legendImg = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ props, s, quads, fit, here: 0 });
  live.current = { props, s, quads, fit, here: live.current.here };
  const frame = useRef<number[] | null>(null);
  const draw = useRef<(now: number) => void>(() => {});
  draw.current = (now: number) => {
    const L = live.current, cv = lightCv.current, gv = glowCv.current, img = legendImg.current;
    if (!cv || !gv || !img || isMouse) return;
    const dpr = Math.min(devicePixelRatio, 1.5), W = Math.max(1, Math.round(box.w * dpr)), H = Math.max(1, Math.round(box.h * dpr));
    for (const c of [cv, gv]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = cv.getContext('2d')!, gg = gv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); gg.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, box.w, box.h); gg.clearRect(0, 0, box.w, box.h);
    const p = L.props, sc2 = L.s, f = frame.current, fixed = sc2?.keyColors;
    const here = p.kbHere ? 1 : 0;
    const own = kb === 'deathstalker';
    const color = (k: Key, i: number): Rgb => {
      const b = /^m([123])$/.exec(k.id);
      if (b) return +b[1] - 1 === p.bank ? [255, 243, 77] : [42, 42, 44];
      if (k.id === 'mr') return p.recording ? [255, 59, 59] : [0, 0, 0];
      if (own) return spectrumAt(k.x, now);
      if (fixed) return fixed[k.id] ?? [0, 0, 0];
      return f ? [f[i * 3] ?? 0, f[i * 3 + 1] ?? 0, f[i * 3 + 2] ?? 0] : [0, 0, 0];
    };
    const ids = new Set<string>();
    p.layout.forEach((k, i) => {
      const q = L.quads[k.id]; if (!q) return;
      ids.add(k.id);
      const usable = sc2?.onKey && sc2.usable ? sc2.usable(k.id) : true;
      const c = led(color(k, i), here * (usable ? 1 : 0.3));
      if (!c) return;
      const pts = q.map(px);
      // Legends: the key's colour (cut by the mask below). Bleed: light escaping round the cap's edge.
      g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      gg.strokeStyle = c; gg.lineWidth = 2.5; gg.beginPath(); pts.forEach(([x, y], j) => (j ? gg.lineTo(x, y) : gg.moveTo(x, y))); gg.closePath(); gg.stroke();
    });
    // Keys the layout does not know (M-keys on other boards, extras): lit by the bank colours only.
    for (const id of ['m1', 'm2', 'm3', 'mr']) if (!ids.has(id) && L.quads[id]) {
      const b = id === 'mr' ? (p.recording ? [255, 59, 59] : [0, 0, 0]) : +id[1] - 1 === p.bank ? [255, 243, 77] : [42, 42, 44];
      const c = led(b as Rgb, here); if (!c) continue;
      g.fillStyle = c; g.beginPath(); L.quads[id].map(px).forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    }
    // Only the legends shine.
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, L.fit.x, L.fit.y, L.fit.w, L.fit.h);
  };
  useEffect(() => {
    let raf = 0, want = false;
    const kick = () => { if (!want) { want = true; raf = requestAnimationFrame(t => { want = false; draw.current(t); }); } };
    const off = onFrame(f => { frame.current = f; kick(); });
    // The DeathStalker cycles its own spectrum: keep drawing at ~30 fps while it is on screen.
    let tick = 0;
    if (kb === 'deathstalker') tick = window.setInterval(kick, 33);
    kick();
    return () => { off(); cancelAnimationFrame(raf); clearInterval(tick); };
  }, [kb]);
  useEffect(() => { requestAnimationFrame(t => draw.current(t)); });
  useEffect(() => {
    if (!legendShown) { legendImg.current = null; return; }
    // The mask is white legends on black: turn its brightness into alpha, which is what canvas masking uses.
    const i = new Image(); i.src = legendShown;
    i.onload = () => {
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
      for (let k = 0; k < a.length; k += 4) { a[k + 3] = a[k]; a[k] = a[k + 1] = a[k + 2] = 255; }
      g.putImageData(d, 0, 0);
      legendImg.current = c; draw.current(performance.now());
    };
  }, [legendShown]);

  // ---- pointer --------------------------------------------------------------------------------------
  const keyAt = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    const u = (e.clientX - r.left - fit.x) / fit.w, v = (e.clientY - r.top - fit.y) / fit.h;
    let best = '', ba = 1e9;
    for (const [id, q] of Object.entries(quads)) if (inQuad(q, u, v)) { const a = area(q); if (a < ba) { ba = a; best = id; } }
    return best;
  };
  const [masks, setMasks] = useState<Record<string, { w: number; h: number; a: Uint8ClampedArray } | null>>({});
  useEffect(() => {
    if (!isHome) return;
    let live = true;
    Promise.all([maskOf(`plates/home_${kb}_mask.png`), maskOf(`plates/home_${mouseMask}_mask.png`)]).then(([k, mo]) => live && setMasks({ keyboard: k, mouse: mo }));
    return () => { live = false; };
  }, [isHome, kb, mouseMask]);
  const deviceAt = (e: { clientX: number; clientY: number }): 'keyboard' | 'mouse' | null => {
    const r = el.getBoundingClientRect();
    const u = (e.clientX - r.left - fit.x) / fit.w, v = (e.clientY - r.top - fit.y) / fit.h;
    for (const d of ['mouse', 'keyboard'] as const) {
      const k = masks[d]; if (!k) continue;
      const x = Math.floor(u * k.w), y = Math.floor(v * k.h);
      if (x >= 0 && y >= 0 && x < k.w && y < k.h && k.a[(y * k.w + x) * 4 + 3] > 40) return d;
    }
    return null;
  };
  const drag = useRef<{ x: number; y: number; paint: boolean; last: string } | null>(null);
  const hovering = useRef<string>('');
  const [cursor, setCursor] = useState('default');
  const onDown = (e: React.PointerEvent) => {
    const id = s?.onKey ? keyAt(e) : '';
    const paint = !!id && (!s!.usable || s!.usable(id));
    drag.current = { x: e.clientX, y: e.clientY, paint, last: id };
    if (paint) s!.onKey!(id, false);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      if (d.paint) { const id = keyAt(e); if (id && id !== d.last && (!s?.usable || s.usable(id))) { d.last = id; s?.onKey?.(id, true); } }
      return;
    }
    const id = s?.onKey ? keyAt(e) : '';
    let hand = !!id && (!s!.usable || s!.usable(id)), over = '';
    if (!hand && s?.onDevice) { const dv = deviceAt(e); if (dv) { hand = true; over = dv; } }
    if (!hand && s?.onPick && isMouse) hand = !!nearestSpot(e);
    if (over !== hovering.current) { hovering.current = over; s?.onHover?.((over || null) as 'keyboard' | 'mouse' | null); }
    setCursor(hand ? 'pointer' : 'default');
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || d.paint || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || !s) return;
    if (s.onDevice) { const dv = deviceAt(e); if (dv) s.onDevice(dv); return; }
    if (s.onPick) { const best = nearestSpot(e); if (best) s.onPick(best); }
  };
  const onLeave = () => { if (hovering.current) { hovering.current = ''; s?.onHover?.(null); } };

  // ---- callouts --------------------------------------------------------------------------------------
  const spotPx = (sp: Spot): [number, number] | null => {
    if (sp.key) { const q = quads[sp.key]; if (!q) return null; return px([q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length]); }
    if (sp.at) return at(sp.on === 'world' ? sp.at : mousePoint(sp.at));
    return null;
  };
  function nearestSpot(e: { clientX: number; clientY: number }) {
    const r = el.getBoundingClientRect(); let best = '', bd = 1e9;
    for (const sp of s?.spots ?? []) { if (sp.key) continue; const p = spotPx(sp); if (!p) continue; const dd = Math.hypot(p[0] - (e.clientX - r.left), p[1] - (e.clientY - r.top)); if (dd < bd) { bd = dd; best = sp.id; } }
    return bd < 90 ? best : '';
  }
  const tags = useRef(new Map<string, HTMLElement>()), lines = useRef(new Map<string, SVGPathElement>());
  const spots = s?.spots ?? [];
  useLayoutEffect(() => {
    const GAP = 10, MARGIN = 14, REACH = 64, w = box.w, h = box.h;
    const pts = spots.map(sp => { const p = spotPx(sp); return p && { sp, n: tags.current.get(sp.id), x: p[0], y: p[1] }; }).filter((p): p is { sp: Spot; n: HTMLElement; x: number; y: number } => !!p && !!p.n);
    for (const p of pts.filter(p => p.sp.side === 't')) {
      const tag = p.n.querySelector('.tag') as HTMLElement, dot = p.n.querySelector('.dot') as HTMLElement, line = lines.current.get(p.sp.id);
      const tw = tag.offsetWidth || 160, th = tag.offsetHeight || 54;
      const x = Math.max(MARGIN, Math.min(w - MARGIN - tw, p.x - tw / 2)), y = Math.max(MARGIN, p.y - REACH - th);
      tag.style.transform = `translate(${x}px, ${y}px)`; dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
      line?.setAttribute('d', `M${p.x} ${y + th}V${p.y}`);
    }
    for (const side of ['l', 'r'] as const) {
      const g = pts.filter(p => p.sp.side === side).sort((a, b) => a.y - b.y);
      if (!g.length) continue;
      const edge = side === 'l' ? Math.min(...g.map(p => p.x)) - REACH : Math.max(...g.map(p => p.x)) + REACH;
      const hs = g.map(p => (p.n.querySelector('.tag') as HTMLElement).offsetHeight || 54);
      const ys: number[] = [];
      g.forEach((p, i) => { ys[i] = Math.max(p.y - hs[i] / 2, i ? ys[i - 1] + hs[i - 1] + GAP : MARGIN); });
      const over = ys[ys.length - 1] + hs[hs.length - 1] - (h - MARGIN);
      if (over > 0) {
        ys[ys.length - 1] -= over;
        for (let i = ys.length - 1; i > 0; i--) ys[i - 1] = Math.min(ys[i - 1], ys[i] - hs[i - 1] - GAP);
        if (ys[0] < MARGIN) { const d = MARGIN - ys[0]; for (let i = 0; i < ys.length; i++) ys[i] += d; }
      }
      g.forEach((p, i) => {
        const tag = p.n.querySelector('.tag') as HTMLElement, dot = p.n.querySelector('.dot') as HTMLElement, line = lines.current.get(p.sp.id);
        const tw = tag.offsetWidth || 160;
        const x = side === 'l' ? Math.max(MARGIN, edge - tw) : Math.min(w - MARGIN - tw, edge);
        tag.style.transform = `translate(${x}px, ${ys[i]}px)`; dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
        const ex = side === 'l' ? x + tw : x, ey = ys[i] + hs[i] / 2, kx = ex + (side === 'l' ? 14 : -14);
        line?.setAttribute('d', `M${ex} ${ey}H${kx}L${p.x} ${p.y}`);
      });
    }
  });

  // HTML pinned to points of the desk: any [data-at="x,y,z"] beside the slot (the pad marks on Home).
  useLayoutEffect(() => {
    const host = el.parentElement; if (!host) return;
    const hb = host.getBoundingClientRect(), sb = el.getBoundingClientRect();
    host.querySelectorAll<HTMLElement>('[data-at]').forEach(n => {
      if (el.contains(n)) return;
      const a = n.dataset.at!.split(',').map(Number) as V3;
      const [x, y] = at(a);
      if (n.dataset.w) { const [x2] = at([a[0] + +n.dataset.w, a[1], a[2]]); n.style.width = (x2 - x).toFixed(1) + 'px'; }
      n.style.left = (sb.left - hb.left + x).toFixed(1) + 'px';
      n.style.top = (sb.top - hb.top + y).toFixed(1) + 'px';
    });
  });

  // ---- device states ---------------------------------------------------------------------------------
  const devices = useMemo(() => {
    const list: { id: 'keyboard' | 'mouse'; here: boolean; link: string; cable: boolean; charging: boolean; c: V3; r: number; port: { at: V3; out: V3 } }[] = [];
    if (isHome || isKb) list.push({ id: 'keyboard', here: props.kbHere, link: props.kbLink, cable: props.kbCable, charging: props.kbCharging, c: kbPoint(11.97, 3.0, MAT_T), r: 0.13, port: PORT.kb });
    if (isHome || isMouse) list.push({ id: 'mouse', here: props.mouseHere, link: props.mouseLink, cable: props.mouseCable, charging: props.mouseCharging, c: MOUSE_MID, r: 0.055, port: PORT.mouse });
    return list;
  }, [isHome, isKb, isMouse, props.kbHere, props.kbLink, props.kbCable, props.kbCharging, props.mouseHere, props.mouseLink, props.mouseCable, props.mouseCharging]);
  // A charge that starts now plays the ring once.
  const chargeSince = useRef<Record<string, number>>({});
  for (const d of devices) {
    if (d.charging && !chargeSince.current[d.id]) chargeSince.current[d.id] = Date.now();
    if (!d.charging) delete chargeSince.current[d.id];
  }
  const metre = (p: V3) => { const a = at(p), b = at([p[0] + 0.1, p[1], p[2]]); return Math.hypot(b[0] - a[0], b[1] - a[1]) * 10; };
  const hot = s?.hot ?? null;
  const padLines = s?.padText ?? [];
  const printAt = at([PAD_AT[0] + PAD[0] / 2 - 0.03, MAT_T, PAD_AT[2] + PAD[1] / 2 - 0.021]);
  const pxPerM = metre([PAD_AT[0], MAT_T, PAD_AT[2]]);

  const layerFor = (i: number) => (isHome ? (i === 1 ? 'keyboard' : i === 2 ? 'mouse' : '') : isMouse ? 'mouse' : 'keyboard');
  const here = (d: string) => (d === 'keyboard' ? props.kbHere : d === 'mouse' ? props.mouseHere : true);
  return (
    <div className={'stageimg' + (ready ? ' ready' : '')} style={{ cursor }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onLeave}>
      <div className="si-fit" style={{ left: fit.x, top: fit.y, width: fit.w, height: fit.h }}>
        {plates.map((u, i) => {
          const d = layerFor(i);
          // On Home each device has its own layer; elsewhere the picture is the device.
          const asleep = d && !here(d) && (isHome || i === 0);
          return (
            <div key={i} className={'si-layer' + (asleep ? ' asleep' : '') + (hot && d === hot ? ' hot' : '')}>
              {isHome && d && <div className={'si-halo' + (devices.find(x => x.id === d)?.charging ? ' charging' : '')}><i style={{ maskImage: `url(plates/home_${d === 'keyboard' ? kb : mouseMask}_mask.png)`, WebkitMaskImage: `url(plates/home_${d === 'keyboard' ? kb : mouseMask}_mask.png)` }} /></div>}
              <img src={u} alt="" draggable={false} />
            </div>
          );
        })}
      </div>
      {!isMouse && <canvas ref={glowCv} className="si-glow" />}
      {!isMouse && <canvas ref={lightCv} className="si-light" />}
      <svg className="si-fx" width={box.w} height={box.h}>
        {/* Marked and pressed keys */}
        {Object.entries(quads).map(([id, q]) => {
          const marked = s?.marked?.includes(id), down = props.pressed.includes(id);
          if (!marked && !down) return null;
          return <polygon key={id} className={(marked ? 'mark' : '') + (down ? ' down' : '')} points={q.map(px).map(p => p.join(',')).join(' ')} />;
        })}
        {devices.map(d => {
          const [cx, cy] = at(d.c), R = d.r * pxPerM;
          const [ax, ay] = at(d.port.at), [ox, oy] = at(d.port.out);
          const cable = d.cable && d.here;
          // The cable leaves the port, bends, and runs off the top of the picture.
          const path = `M${ax} ${ay} Q${ox} ${oy} ${ox + (ox - ax) * 0.4} ${-40}`;
          return (
            <g key={d.id} className={'si-dev ' + d.id}>
              {!d.here && <circle className="si-search" cx={cx} cy={cy} r={R} />}
              {isHome && d.here && !cable && LINK_TINT[d.link] && <g className="si-radio" style={{ color: LINK_TINT[d.link] }}>{[0, 1, 2].map(i => <circle key={i} cx={cx} cy={cy} r={R} style={{ animationDelay: `${i * 0.9}s` }} />)}</g>}
              {cable && <g className={'si-cable' + (d.charging ? ' charging' : '')}><path className="wire" d={path} style={{ strokeWidth: Math.max(2, 0.0035 * pxPerM) }} /><path className="flow" d={path} /></g>}
              {d.charging && d.here && <circle key={chargeSince.current[d.id]} className="si-ring" cx={cx} cy={cy} r={R * 1.6} />}
            </g>
          );
        })}
      </svg>
      {padLines.length > 0 && isHome && (
        <div className="si-print" style={{ left: printAt[0], top: printAt[1], fontSize: Math.max(8, 0.0095 * pxPerM) }}>
          <b>{padLines[0]}</b>{padLines.slice(1).map((l, i) => <span key={i}>{l}</span>)}
        </div>
      )}
      <svg className="m3d-lines" aria-hidden="true">{spots.map(sp => <path key={sp.id} className={s?.selected === sp.id ? 'sel' : ''} ref={n => { if (n) lines.current.set(sp.id, n); else lines.current.delete(sp.id); }} />)}</svg>
      {spots.map(sp => (
        <div key={sp.id} ref={n => { if (n) tags.current.set(sp.id, n); else tags.current.delete(sp.id); }} className={'m3d-spot ' + sp.side + (s?.selected === sp.id ? ' sel' : '') + (props.pressed.includes(sp.id) || (sp.key && props.pressed.includes(sp.key)) ? ' down' : '')}>
          <i className="dot" />
          <button className="tag" onPointerDown={e => e.stopPropagation()} onClick={() => s?.onPick?.(sp.id)} aria-pressed={s?.selected === sp.id}>
            {sp.icon}<span><b>{sp.title}</b>{sp.lines.map((l, i) => <small key={i}>{l}</small>)}</span>
          </button>
        </div>
      ))}
      {s?.nudge && isMouse && (() => { const [x, y] = at(mousePoint([0, 0.04, 0])); return <i className="si-nudge" style={{ left: x, top: y }} />; })()}
    </div>
  );
}
