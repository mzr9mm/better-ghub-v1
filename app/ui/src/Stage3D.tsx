// One 3D desk for the whole app: the G915 and the MX Master 3 on a desk mat, lit like the Cycles
// studio in 3d/work. There is a single canvas; each page marks where it wants the desk with a
// <StageSlot> and says what the camera should look at. When the page changes, the canvas glides to
// the new slot and the camera flies to the new view, so moving around the app feels continuous.
// The model files are not in the public repo (see 3d/README.md); without them pages use the SVGs.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Key, Rgb } from './api';
import { onFrame } from './frames';
import { Cable } from './Cable';

export type MouseColor = 'midgrey' | 'graphite' | 'palegrey';
/** Which 3D model stands for the connected device. The MX Master 3 uses the 3S model (same shell). */
export type MouseModel = 'mx3' | 'mx3s' | 'g604';
export type KbModel = 'g915' | 'deathstalker' | 'mxkeys' | 'mxmini';
/** The two official finishes of each mouse, light one first. */
export const FINISHES: Record<MouseModel, [MouseColor, string][]> = {
  mx3: [['midgrey', 'Mid Grey'], ['graphite', 'Graphite']],
  mx3s: [['palegrey', 'Pale Grey'], ['graphite', 'Graphite']],
  g604: [],
};
export const mouseModelOf = (name: string): MouseModel => /G604/i.test(name) ? 'g604' : /3S/i.test(name) ? 'mx3s' : 'mx3';
export const kbModelOf = (name: string): KbModel => /DeathStalker/i.test(name) ? 'deathstalker' : /MX Keys Mini/i.test(name) ? 'mxmini' : /MX Keys/i.test(name) ? 'mxkeys' : 'g915';
/** Devices with a charging (or data) port, and where it is: model space, pointing out of the port. */
const PORTS: Partial<Record<MouseModel | KbModel, { at: V3 | 'node'; dir: V3 }>> = {
  mx3: { at: [0, 0.0105, 0.0616], dir: [0, 0, 1] },
  mx3s: { at: [0, 0.0105, 0.0616], dir: [0, 0, 1] },
  g915: { at: [0, 0, 0], dir: [0, 0, -1] },          // set from the layout below (kbPoint)
  deathstalker: { at: 'node', dir: [0, 0, -1] },      // the model's "Port"
};
export type V3 = [number, number, number];
/** Camera around `target`: azimuth from the front (+z, where the user sits), elevation, distance. Degrees, metres. */
export interface View { target: V3; az: number; el: number; dist: number; /** Width and depth (m) to fit in the slot: sets the distance. */ fit?: [number, number] }
/** A callout pinned to a point: `at` in the space of `on` (mouse model space by default), or the top of a key. */
export interface Spot { id: string; at?: V3; on?: 'mouse' | 'world'; key?: string; side: 'l' | 'r' | 't'; title: string; lines: ReactNode[]; icon?: ReactNode }

// ---- where things stand on the desk ------------------------------------------------------------

const U = 0.01905;                  // key pitch
export const MAT_T = 0.003;                // desk mat thickness: both devices stand on it
const KB_TOP = MAT_T + 0.0195;      // top of the caps
// Placement as the owner set it in Blender (3d/work-new/desk_scene.blend, 3 Dec 2026).
/** Keyboard placement: square to the desk; keyboard and mouse together centred on the pad (owner, 3 Dec). */
const KB_AT: V3 = [0.0018, MAT_T - 0.0008, 0.072];
/** Mouse placement: right of the keyboard, turned to face away from the user, toed in 30 degrees. */
const MOUSE_AT: V3 = [0.3401, MAT_T, -0.002];
/** Where the mouse body sits (the 3S model's root is offset from its shell), as in the pictures. */
export const MOUSE_MID: V3 = [0.3632, MAT_T, 0.0743];
/** Moved by the owner in desk_scene_v2.blend (3 Dec): Blender (0.3401, 0.0020), turned 150.07 degrees. */
const MOUSE_TURN = 150.074;
const rad = THREE.MathUtils.degToRad;
/** Spot strength over each connected device (candela). */
const SPOT = { kb: 1.6, mouse: 1.8 };
/** The desk pad: size and centre. */
export const PAD: [number, number] = [1.0, 0.5];
export const PAD_AT: V3 = [0.1, MAT_T, 0.07];

/** A point on the keyboard from layout units (the layout of app/src/layout.rs). */
export function kbPoint(x: number, y: number, up = KB_TOP): V3 { const p = kbLocal(x, y, up - MAT_T); return [KB_AT[0] + p[0], KB_AT[1] + p[1], KB_AT[2] + p[2]]; }
/** The same point in the keyboard model's own space (inside its rig). */
function kbLocal(x: number, y: number, up: number): V3 { return [(x - 11.97) * U, up, (y - 3.57) * U]; }
/** A point given in mouse model space, on the desk. */
export function mousePoint(p: V3): V3 {
  const t = rad(MOUSE_TURN), c = Math.cos(t), s = Math.sin(t);
  return [MOUSE_AT[0] + p[0] * c + p[2] * s, MOUSE_AT[1] + p[1], MOUSE_AT[2] - p[0] * s + p[2] * c];
}
/** A view given around the mouse (its own space), on the desk. */
export function mouseView(v: View): View { return { target: mousePoint(v.target), az: v.az + MOUSE_TURN, el: v.el, dist: v.dist }; }

// ---- slot store: which page wants the desk, where, and with what view ---------------------------

export interface Scene {
  view: View; spots?: Spot[]; selected?: string; idle?: boolean;
  /** The pre-rendered picture for this view (StageImg): home, kb_light, kb_full, kb_remap, kb_g, mouse_main, mouse_front, mouse_top. */
  shot?: string;
  /** A soft spot over each connected device (on unless false). */
  lit?: boolean;
  /** Lines printed on the pad, bottom right. */
  padText?: string[];
  /** The mouse nudges up, right, down, left in turn (gesture help). */
  nudge?: boolean;
  onPick?: (id: string) => void;
  /** Click (or drag over) keys. */
  onKey?: (id: string, drag: boolean) => void;
  /** Fixed key colours instead of the live lighting (painting). */
  keyColors?: Record<string, Rgb> | null;
  /** Keys that can be clicked; others are dimmed while `onKey` is set. */
  usable?: (id: string) => boolean;
  /** Keys shown as selected. */
  marked?: string[];
  /** Clicking a device (on Home). */
  onDevice?: (d: 'keyboard' | 'mouse') => void;
  /** The pointer came over a device or left it (on Home). */
  onHover?: (d: 'keyboard' | 'mouse' | null) => void;
  /** A device to bring forward: its spot light brightens. */
  hot?: 'keyboard' | 'mouse' | null;
}
let slot: { el: HTMLElement; scene: Scene; n: number } | null = null;
const subs = new Set<() => void>();
const store = {
  set(el: HTMLElement, scene: Scene) { slot = { el, scene, n: (slot?.n ?? 0) + 1 }; subs.forEach(f => f()); },
  clear(el: HTMLElement) { if (slot?.el === el) { slot = null; subs.forEach(f => f()); } },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  get: () => slot,
};
export const stageStore = store;

/** Where a page wants the desk. Renders an empty box the desk is drawn over. */
export function StageSlot({ className, children, ...scene }: Scene & { className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { store.set(ref.current!, scene); });
  useEffect(() => { const el = ref.current!; return () => store.clear(el); }, []);
  return <div ref={ref} className={'stage-slot' + (className ? ' ' + className : '')}>{children}</div>;
}

// ---- assets ------------------------------------------------------------------------------------

const MOUSE_FILE: Record<MouseModel, string> = { mx3: 'models/mx-master-3s/mx-master-3s.glb', mx3s: 'models/mx-master-3s/mx-master-3s.glb', g604: 'models/g604/g604.glb' };
const KB_FILE: Partial<Record<KbModel, string>> = { g915: 'models/g915/g915.glb', deathstalker: 'models/deathstalker/deathstalker.glb' };
/** Dev only: ?placeholder shows the stand-in models, as for a device without its own. */
const forcePlaceholder = import.meta.env.DEV && location.search.includes('placeholder');
const glbs = new Map<string, Promise<THREE.Group | null>>();
function loadGlb(url: string) {
  let p = glbs.get(url);
  if (!p) { p = forcePlaceholder ? Promise.resolve(null) : new GLTFLoader().loadAsync(url).then(g => g.scene, () => null); glbs.set(url, p); }
  return p;
}
const loadMouse = (m: MouseModel) => loadGlb(MOUSE_FILE[m]);
const loadKb = (m: KbModel) => (KB_FILE[m] ? loadGlb(KB_FILE[m]!) : Promise.resolve(null));
/** Which 3D models are there; null while finding out. */
export function useModels() {
  const [m, set] = useState<{ mouse: boolean | null; keyboard: boolean | null }>({ mouse: null, keyboard: null });
  useEffect(() => {
    let live = true;
    fetch('plates/plates_geo.json').then(r => r.ok).catch(() => false).then(ok => {
      if (!live) return;
      if (ok) { set({ mouse: true, keyboard: true }); return; }
    loadMouse('mx3').then(a => live && set(s => ({ ...s, mouse: !!a })));
    // A keyboard without its own model gets the stand-in built from its layout, so it is always 3D.
    loadKb('g915').then(() => live && set(s => ({ ...s, keyboard: true })));
    });
    return () => { live = false; };
  }, []);
  return m;
}

// The MX Master model's colour comes from its base texture: one per finish, made in Blender
// (3d/work-new/23_export_app.py) from the original by moving its grey bands.
const finishTex = new Map<MouseColor, THREE.Texture>();
function finishTexture(c: MouseColor, onLoad: () => void) {
  let t = finishTex.get(c);
  if (!t) {
    t = new THREE.TextureLoader().load(`models/mx-master-3s/base_${c}.jpg`, onLoad);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; finishTex.set(c, t);
  }
  return t;
}

/** Canvas texture helper. */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Brushed aluminium: fine streaks along x, used as roughness (and a whisper of colour). */
function brushedTex() {
  const t = canvasTex(8, 1024, g => {
    for (let y = 0; y < 1024; y++) { const v = 150 + Math.random() * 55 + (Math.random() < 0.06 ? 45 : 0) - (Math.random() < 0.05 ? 40 : 0); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 8, 1); }
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
/** Soft rounded square, white in the middle, for the light under each key. */
function glowTex() {
  return canvasTex(64, 64, g => {
    const r = g.createRadialGradient(32, 32, 6, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
}
/** The desk baked in Blender (tools/desk/make_desk.py): one seamless tile, 0.48 m square. */
const DESK_TILE = 0.48;
function deskBaked(mat: THREE.MeshStandardMaterial, size: number, onLoad: () => void) {
  const l = new THREE.TextureLoader();
  const set = (t: THREE.Texture, srgb: boolean) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(size / DESK_TILE, size / DESK_TILE); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; };
  l.load('desk/desk_color.jpg', t => { set(t, true); mat.map = t; mat.color.set('#c8c2ba'); mat.needsUpdate = true; onLoad(); });
  l.load('desk/desk_normal.png', t => { set(t, false); mat.normalMap = t; mat.normalScale.set(0.8, -0.8); mat.needsUpdate = true; onLoad(); });
}
/** Fallback desk: oiled walnut planks running left to right. */
function deskTex() {
  const t = canvasTex(2048, 2048, g => {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const PLANK = 2048 / 7;
    for (let p = 0; p < 7; p++) {
      const y0 = p * PLANK, base = [rnd(78, 96), rnd(50, 62), rnd(34, 42)];
      g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, y0, 2048, PLANK);
      // Grain: long wavy lines, mostly dark, some light, and a couple of knots of tighter rings.
      for (let i = 0; i < 260; i++) {
        const y = y0 + Math.random() * PLANK, dark = Math.random() < 0.62, a = rnd(0.04, 0.16);
        g.strokeStyle = dark ? `rgba(28,16,9,${a})` : `rgba(150,108,72,${a * 0.7})`; g.lineWidth = rnd(0.6, 3.2);
        const f1 = rnd(160, 420), f2 = rnd(40, 90), ph = rnd(0, 9), amp = rnd(2, 9);
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= 2048; x += 32) g.lineTo(x, y + Math.sin(x / f1 + ph) * amp + Math.sin(x / f2 + ph * 2) * 0.8);
        g.stroke();
      }
      for (let k = 0; k < 2; k++) {
        const cx = rnd(150, 1900), cy = y0 + rnd(PLANK * 0.25, PLANK * 0.75);
        for (let r = 4; r < 60; r += rnd(3, 6)) { g.strokeStyle = `rgba(30,17,9,${rnd(0.05, 0.14)})`; g.lineWidth = rnd(0.8, 2); g.beginPath(); g.ellipse(cx, cy, r * 3.2, r * 0.7, 0, 0, Math.PI * 2); g.stroke(); }
      }
      // The joint between planks.
      g.fillStyle = 'rgba(10,6,3,.75)'; g.fillRect(0, y0, 2048, 3);
    }
  });
  t.anisotropy = 8; return t;
}
// ---- stand-ins for devices that have no model yet -----------------------------------------------
// They use the same names as a real model (a group per key named by its id, a cap of material Cap,
// a legend of material led_<id>, a Deck), so lighting, clicks and callouts work unchanged.
// A real model replaces them: see CONTRIBUTING.md, "3D models".

/** A plain keyboard built from the layout. */
function placeholderKb(layout: Key[]) {
  const g = new THREE.Group(); g.name = 'placeholder';
  const named = (n: string) => new THREE.MeshStandardMaterial({ name: n });
  const xs = layout.flatMap(k => [k.x, k.x + k.w]), ys = layout.flatMap(k => [k.y, k.y + k.h]);
  const a = kbLocal(Math.min(...xs) - 0.45, Math.min(...ys) - 0.45, 0), b = kbLocal(Math.max(...xs) + 0.45, Math.max(...ys) + 0.45, 0);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(b[0] - a[0], 0.012, b[2] - a[2]), named('Deck'));
  deck.name = 'Deck'; deck.position.set((a[0] + b[0]) / 2, 0.006, (a[2] + b[2]) / 2); g.add(deck);
  const cap = named('Cap');
  for (const k of layout) {
    const node = new THREE.Group(); node.name = k.id;
    const p = kbLocal(k.x + k.w / 2, k.y + k.h / 2, 0); node.position.set(p[0], 0.012, p[2]);
    const round = k.group === 'media' || k.group === 'logo';
    const w = k.w * U - 0.0026, d = k.h * U - 0.0026, top = round ? 0.004 : 0.0065;
    const body = new THREE.Mesh(round ? new THREE.CylinderGeometry(w * 0.4, w * 0.4, top, 24) : new THREE.BoxGeometry(w, top, d), cap);
    body.position.y = top / 2;
    const s = Math.min(w, d) * 0.3;
    const legend = new THREE.Mesh(new THREE.PlaneGeometry(s, s), named('led_' + k.id));
    legend.rotation.x = -Math.PI / 2; legend.position.y = top + 0.0002;
    node.add(body, legend); g.add(node);
  }
  return g;
}
/** A plain mouse shape. */
function placeholderMouse() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.MeshStandardMaterial({ color: '#3a3d44', roughness: 0.6 }));
  m.scale.set(0.034, 0.021, 0.058);
  const g = new THREE.Group(); g.name = 'placeholder'; g.add(m); return g;
}

function roundedShape(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}

/** Spectrum cycling across the board: the colour of a key at layout x, now. */
function spectrumAt(x: number, now: number): Rgb {
  const c = new THREE.Color().setHSL(((x / 24 + now / 6000) % 1 + 1) % 1, 1, 0.5);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

// ---- camera ------------------------------------------------------------------------------------

/** Strength of the light under each key (added before tone mapping). */
const GLOW = 0.3;
/** The lens: 50 mm on a 36 x 24 mm sensor (as in desk_scene.blend); no depth of field, at the owner's choice. */
const LENS = { f: 0.05, sensor: 0.036, fovY: 2 * Math.atan(0.012 / 0.05) * 180 / Math.PI };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Camera moves: a quick start and a long soft landing. */
const glide = (t: number) => 1 - Math.pow(1 - t, 4);
const FLY_MS = 520;
function camPos(v: View) {
  const e = rad(v.el), a = rad(v.az);
  return new THREE.Vector3(v.target[0] + v.dist * Math.cos(e) * Math.sin(a), v.target[1] + v.dist * Math.sin(e), v.target[2] + v.dist * Math.cos(e) * Math.cos(a));
}
/** Between two views; the azimuth takes the short way round, and long trips lift slightly on the way. */
function mixView(a: View, b: View, t: number): View {
  let d = b.az - a.az; d = ((d % 360) + 540) % 360 - 180;
  const travel = Math.hypot(...a.target.map((x, i) => x - b.target[i]) as V3);
  return {
    target: a.target.map((x, i) => x + (b.target[i] - x) * t) as V3, az: a.az + d * t,
    el: a.el + (b.el - a.el) * t + Math.sin(t * Math.PI) * Math.min(5, travel * 16),
    dist: a.dist + (b.dist - a.dist) * t + Math.sin(t * Math.PI) * Math.min(0.05, travel * 0.15),
  };
}
/** LEDs look brighter than their numbers; the hue stays true. */
function ledColor(c: Rgb, out: THREE.Color) {
  const top = Math.max(...c);
  if (top < 4) return out.setRGB(0, 0, 0);
  const lift = Math.pow(top / 255, 0.55) * 255 / top;
  return out.setRGB(Math.min(255, c[0] * lift) / 255, Math.min(255, c[1] * lift) / 255, Math.min(255, c[2] * lift) / 255, THREE.SRGBColorSpace);
}

// ---- the stage ---------------------------------------------------------------------------------

interface Props {
  mouseColor: MouseColor; mouseHere: boolean; kbHere: boolean; layout: Key[]; bank: number; recording: boolean; pressed: string[];
  mouseModel: MouseModel; kbModel: KbModel;
  /** How the keyboard is connected ("Lightspeed", "Bluetooth", "USB cable"): lights its link button. */
  kbLink: string;
  /** A cable is in the port (charging, or a wired link), and whether the battery is charging. */
  mouseCable: boolean; kbCable: boolean; mouseCharging: boolean; kbCharging: boolean;
}

/** The desk, drawn once for the whole app over whichever <StageSlot> is on screen. */
export function Stage3D(props: Props) {
  const cur = useSyncExternalStore(store.sub, store.get);
  const scene = cur?.scene;
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const lines = useRef(new Map<string, SVGPathElement>());
  const live = useRef({ props, scene, el: cur?.el ?? null, ver: 0 });
  // Every render (new page settings, colours, bank) bumps the version so the next frame repaints.
  live.current = { props, scene, el: cur?.el ?? null, ver: live.current.ver + 1 };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = box.current!;
    let dead = false, raf = 0;
    let mouseHere = 0, kbHere = 0, lit = 0, dirty = true, lastDraw = 0, seen = -1;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.05 * 2 ** 0.07;   // Blender view exposure +0.07
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(renderer.domElement);
    const world = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    world.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    world.environmentIntensity = 0.035;

    // Lights: the Cycles studio, scaled to the desk. Soft key, strong cool rim from behind, warm
    // kicker from the right, a long strip for the highlight on the aluminium. The set turns with
    // the camera so the rim always stays behind the devices.
    RectAreaLightUniformsLib.init();
    const lights = new THREE.Group(); world.add(lights);
    const area = (color: string, power: number, w: number, h: number, at: V3) => {
      const l = new THREE.RectAreaLight(color, power, w, h); l.position.set(...at); l.lookAt(0.08, 0.02, 0); lights.add(l); return l;
    };
    // Dim room: a low cool rim from behind, a warm low fill from the right. Nothing from above or
    // from the camera's side, so flat metal never mirrors a light into the lens.
    area('#c7dbff', 6, 0.9, 0.08, [0.1, 0.22, -0.95]);
    area('#ffd9b0', 1.2, 0.25, 0.5, [1.0, 0.16, 0.05]);
    area('#e8eeff', 0.35, 0.6, 0.4, [-1.0, 0.3, 0.2]);
    // A 50 mm lens on a full-frame sensor (27 degrees tall), like the cameras in desk_scene.blend.
    const cam = new THREE.PerspectiveCamera(LENS.fovY, 1, 0.005, 8);
    // The scene, then tone mapping (so the key glows add up before it, as in Blender).
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(world, cam));
    composer.addPass(new OutputPass());

    // Desk and mat.
    const wood = deskTex(); wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(1.4, 1.4);
    const deskMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.84, metalness: 0 });
    deskBaked(deskMat, 3.36, () => { dirty = true; });
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(3.36, 3.36), deskMat);
    desk.rotation.x = -Math.PI / 2; desk.position.set(0.1, 0, 0.03); world.add(desk);
    // A large felt desk pad with a stitched edge.
    const matGeo = new THREE.ExtrudeGeometry(roundedShape(PAD[0], PAD[1], 0.028), { depth: MAT_T - 0.0016, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0012, bevelSegments: 2 });
    matGeo.rotateX(-Math.PI / 2);
    // Dark grey felt: lighter than black to soften the contrast, darker than the Blender render (owner, 3 Dec).
    const felt = new THREE.MeshStandardMaterial({ color: '#2a2b31', roughness: 0.97 });
    const mat = new THREE.Mesh(matGeo, felt);
    mat.position.set(PAD_AT[0], 0.0008, PAD_AT[2]); world.add(mat);
    // The stitch ring and the inner felt lie a hair above the pad: polygon offset keeps them from
    // flickering into each other (stripes) at desk distance.
    const stitch = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(PAD[0] - 0.008, PAD[1] - 0.008, 0.024)), new THREE.MeshStandardMaterial({ color: '#3b3c42', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    const innerFelt = felt.clone(); innerFelt.polygonOffset = true; innerFelt.polygonOffsetFactor = -4; innerFelt.polygonOffsetUnits = -8;
    const inner = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(PAD[0] - 0.014, PAD[1] - 0.014, 0.021)), innerFelt);
    for (const [m, y] of [[stitch, MAT_T + 0.0001], [inner, MAT_T + 0.0002]] as const) { m.rotation.x = -Math.PI / 2; m.position.set(PAD_AT[0], y, PAD_AT[2]); world.add(m); }
    // Status printed into the pad as one line along the bottom edge, like the maker's mark on a good desk mat.
    const PRINT: [number, number] = [0.78, 0.019];
    const printCv = document.createElement('canvas'); printCv.width = 4800; printCv.height = Math.round(4800 * PRINT[1] / PRINT[0]);
    const printTex = new THREE.CanvasTexture(printCv); printTex.colorSpace = THREE.SRGBColorSpace; printTex.anisotropy = 8;
    const print = new THREE.Mesh(new THREE.PlaneGeometry(...PRINT), new THREE.MeshStandardMaterial({ map: printTex, transparent: true, roughness: 1, depthWrite: false }));
    print.rotation.x = -Math.PI / 2; print.position.set(PAD_AT[0] + PAD[0] / 2 - 0.035 - PRINT[0] / 2, MAT_T + 0.0005, PAD_AT[2] + PAD[1] / 2 - 0.02 - PRINT[1] / 2); world.add(print);
    let printed = '';
    const printPad = (lines: string[]) => {
      const k = lines.join('|'); if (k === printed) return; printed = k;
      const g = printCv.getContext('2d')!; g.clearRect(0, 0, printCv.width, printCv.height);
      const H = printCv.height, ls = (px: number) => { if ('letterSpacing' in g) (g as unknown as { letterSpacing: string }).letterSpacing = px + 'px'; };
      g.textBaseline = 'middle'; g.textAlign = 'right';
      // Right to left: the details, then the profile name in front of them.
      g.font = `500 ${Math.round(H * 0.5)}px "Segoe UI Variable Text", "Segoe UI", sans-serif`; ls(Math.round(H * 0.06));
      const rest = lines.slice(1).join('   ·   ');
      g.fillStyle = 'rgba(170,166,158,.62)'; g.fillText(rest, printCv.width - 8, H * 0.55);
      const w = rest ? g.measureText(rest).width + H * 0.9 : 0;
      g.font = `600 ${Math.round(H * 0.62)}px "Segoe UI Variable Display", "Segoe UI", sans-serif`; ls(Math.round(H * 0.16));
      g.fillStyle = 'rgba(206,200,188,.78)'; g.fillText((lines[0] ?? '').toUpperCase(), printCv.width - 8 - w, H * 0.55);
      printTex.needsUpdate = true; dirty = true;
    };
    // Each device has its own soft spot, on while the device is connected. From the far left and fairly
    // low (its mirror angle points right, where no camera stands). Fixed where the owner placed them in
    // desk_scene.blend: they do not follow the devices.
    const spot = (at: V3, aim: V3, angle: number) => {
      const l = new THREE.SpotLight('#fff1e0', 0, 0, rad(angle), 1, 2);
      l.position.set(...at); l.target.position.set(...aim); world.add(l, l.target); return l;
    };
    // Aimed where the owner aimed them, moved with the devices when they were centred on the pad.
    const kbSpot = spot([-1.16, 0.85, 0.15], [0.0439, 0, 0.0945], 17), mouseSpot = spot([-0.815, 0.85, 0.185], [0.336, 0, 0.0582], 6);
    const shadowTex = canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(0.55, 'rgba(0,0,0,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    const shadow = (w: number, d: number) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })); s.rotation.x = -Math.PI / 2; s.position.y = MAT_T + 0.0003; return s; };

    // Light on the pad, balanced by the owner in Blender against the keyboard's own light: six soft
    // spots from high up, positions, aim and cone from desk_scene.blend (3 Dec 2026).
    const padSpots = ([
      [[0.5488, 1.7145, 1.7765], [-0.0622, 0, 0.7452], 15], [[0.0499, 1.7633, 1.8555], [0.2438, 0, 0.732], 15], [[0.1, 1.7145, 1.8884], [0.1, 0, 0.7961], 15],
      [[0.1984, 1.7228, 0.6121], [0.1984, 0, -0.4855], 15], [[1.3551, 1.6673, 0.8791], [0.761, 0, -0.1239], 24.97], [[0.0499, 1.7716, 0.5791], [-0.5409, 0, -0.3324], 15],
    ] as [V3, V3, number][]).map(([at, aim, a]) => {
      const l = new THREE.SpotLight('#ffe9d2', 0, 0, rad(a), 0.85, 2);
      l.position.set(...at); l.target.position.set(...aim);
      world.add(l, l.target); return l;
    });
    const PAD_LIGHT = 7.14;

    // ---- mouse
    const mouseRig = new THREE.Group(); mouseRig.position.set(...MOUSE_AT); mouseRig.rotation.y = rad(MOUSE_TURN); world.add(mouseRig);
    const ms = shadow(0.13, 0.18); ms.position.set(0, 0.0003, 0); mouseRig.add(ms);
    let mouseMeshes: THREE.Mesh[] = [], mouseColor: MouseColor | null = null, mouseModel: MouseModel | null = null, mouseObj: THREE.Object3D | null = null;
    const finishMats = new Map<string, THREE.MeshStandardMaterial>();
    let ledMats: THREE.MeshStandardMaterial[] = [];
    const paintMouse = (c: MouseColor) => {
      if (c === mouseColor || (mouseModel !== 'mx3' && mouseModel !== 'mx3s')) return;
      mouseColor = c;
      const tex = finishTexture(c, () => { dirty = true; });
      for (const mesh of mouseMeshes) {
        const orig = mesh.userData.orig as THREE.MeshStandardMaterial;
        if (!orig?.map) continue;
        const key = orig.uuid + c;
        let m = finishMats.get(key);
        if (!m) { m = orig.clone(); m.map = tex; finishMats.set(key, m); }
        mesh.material = m;
      }
      ledMats = mouseMeshes.map(x => x.material as THREE.MeshStandardMaterial).filter(m => m.emissiveMap);
      dirty = true;
    };
    const setMouse = (model: MouseModel) => {
      mouseModel = model; mouseColor = null;
      loadMouse(model).then(g => {
        if (dead || mouseModel !== model) return;
        if (mouseObj) mouseRig.remove(mouseObj);
        mouseMeshes = []; ledMats = [];
        mouseObj = g ? g.clone(true) : placeholderMouse();
        mouseObj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.orig = m.material; mouseMeshes.push(m); } });
        mouseRig.add(mouseObj);
        mouseColor = null; paintMouse(live.current.props.mouseColor);
        mouseCable.reset(); setReady(true); dirty = true;
      });
    };

    // ---- keyboard
    const kbRig = new THREE.Group(); kbRig.position.set(...KB_AT); world.add(kbRig);
    const ks = shadow(0.56, 0.2); ks.position.y = 0.0003; kbRig.add(ks);
    type KeyPart = { node: THREE.Object3D; y: number; down: number; legend: THREE.MeshStandardMaterial; glow: THREE.Mesh; center: THREE.Vector3; size: THREE.Vector3 };
    const keys = new Map<string, KeyPart>();
    let kbMeshes: THREE.Mesh[] = [];
    let bankMats: THREE.MeshStandardMaterial[] = [];
    /** The G915's link buttons and battery light, lit by the state. */
    let linkMats: Record<string, THREE.MeshStandardMaterial> = {};
    const glowMap = glowTex();
    const black = new THREE.Color(0, 0, 0), tmp = new THREE.Color();
    let kbModel: KbModel | null = null, kbObj: THREE.Object3D | null = null;
    const kbPort = { at: new THREE.Vector3(), ok: false };
    const setKb = (which: KbModel) => {
      kbModel = which;
      loadKb(which).then(g => {
      if (dead || kbModel !== which) return;
      if (kbObj) kbRig.remove(kbObj);
      keys.clear(); kbMeshes = []; bankMats = []; linkMats = {};
      const model = g ? g.clone(true) : placeholderKb(live.current.props.layout);
      kbObj = model;
      const brushed = brushedTex();
      const M = {
        // Matte dark grey with a navy tint: the brushing is in the colour only, so no band of light runs across the board.
        Deck: new THREE.MeshStandardMaterial({ color: '#4b5263', map: brushed, metalness: 0.08, roughness: 0.92 }),
        Chamfer: new THREE.MeshStandardMaterial({ color: '#59606f', metalness: 0.25, roughness: 0.7 }),
        Body: new THREE.MeshStandardMaterial({ color: '#0f0f10', roughness: 0.55 }),
        Rubber: new THREE.MeshStandardMaterial({ color: '#0c0c0c', roughness: 0.9 }),
        Cap: new THREE.MeshStandardMaterial({ color: '#19191b', roughness: 0.72 }),
        Switch: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.4 }),
        Stem: new THREE.MeshStandardMaterial({ color: '#6a3a1c', roughness: 0.45 }),
        Gloss: new THREE.MeshPhysicalMaterial({ color: '#060607', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
        Print: new THREE.MeshStandardMaterial({ color: '#a7aab0', roughness: 0.5 }),
        Roller: new THREE.MeshStandardMaterial({ color: '#8e9298', metalness: 1, roughness: 0.3 }),
        Tub: new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.9 }),
        WhiteLed: new THREE.MeshStandardMaterial({ color: '#0c0c0c', emissive: '#ffffff', emissiveIntensity: 0.9 }),
      } as Record<string, THREE.Material>;
      const legends = new Map<string, THREE.MeshStandardMaterial>();
      const legendMat = (id: string) => {
        let m = legends.get(id);
        if (!m) { m = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.5, emissive: '#000000', emissiveIntensity: 1.1 }); legends.set(id, m); }
        return m;
      };
      model.traverse(o => {
        const mesh = o as THREE.Mesh;
        // The DeathStalker's own short cable stub: the app draws a whole one.
        if (o.name === 'Cable') { o.visible = false; return; }
        if (!mesh.isMesh) return;
        kbMeshes.push(mesh);
        // The LIGHTSPEED and Bluetooth buttons each get their own light.
        const own = /^(lightspeed|bluetooth)(_legend)?$/.exec(mesh.name)?.[1];
        const swap = (m: THREE.Material) => {
          const n = m.name.replace(/\.\d+$/, '');
          if (n.startsWith('led_') || n.startsWith('under_')) return legendMat(n.slice(n.indexOf('_') + 1));
          if (own && n === 'WhiteLed') return (linkMats[own] ??= (M.WhiteLed as THREE.MeshStandardMaterial).clone());
          return M[n] ?? m;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
        // The deck needs UVs for the brushing: planar, streaks along x.
        if (mesh.name === 'Deck' || (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).includes(M.Deck)) {
          const p = mesh.geometry.attributes.position, uv = new Float32Array(p.count * 2);
          for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 2; uv[i * 2 + 1] = p.getZ(i) * 6; }
          mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        }
      });
      // The battery light on the G915 (between CAPS LOCK and BATTERY labels): green while charging.
      if (which === 'g915') {
        const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.009, 0.009), new THREE.MeshBasicMaterial({ map: glowMap, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        const b = kbLocal(14.75, 0.62, 0.0136); dot.rotation.x = -Math.PI / 2; dot.position.set(b[0], b[1], b[2]); dot.name = 'battery_glow';
        model.add(dot); linkMats.battery = dot.material as unknown as THREE.MeshStandardMaterial;
      }
      // The keyboard's port: the G915's micro-USB at the back, right of the middle; the DeathStalker's cable exit.
      kbPort.ok = false;
      if (which === 'g915') { const q = kbLocal(15.2, -0.28, 0.0062); kbPort.at.set(q[0], q[1], q[2]); kbPort.ok = true; }
      const portNode = model.getObjectByName('Port');
      if (portNode) { const bb = new THREE.Box3().setFromObject(portNode), c = bb.getCenter(new THREE.Vector3()); kbPort.at.set(c.x, c.y, bb.min.z + 0.001); kbPort.ok = true; }
      const ids = new Set([...live.current.props.layout.map(k => k.id), 'm1', 'm2', 'm3', 'mr', 'fn']);
      const glowY = which === 'deathstalker' ? 0.0127 : 0.01365;
      const bb = new THREE.Box3();
      for (const node of [...model.children]) {
        if (!ids.has(node.name)) continue;
        bb.setFromObject(node);
        const center = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(size.x + 0.009, size.z + 0.009), new THREE.MeshBasicMaterial({ map: glowMap, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.rotation.x = -Math.PI / 2; glow.position.set(center.x, glowY, center.z); glow.renderOrder = 2;
        if (node.name !== 'logo') model.add(glow); else glow.visible = false;
        keys.set(node.name, { node, y: node.position.y, down: 0, legend: legendMat(node.name), glow, center, size });
      }
      for (const b of ['m1', 'm2', 'm3', 'mr']) bankMats.push(legendMat(b));
      kbRig.add(model); kbCable.reset(); setReady(true); dirty = true;
      if (import.meta.env.DEV) Object.assign(window, { __kb: { keys, model, legends, kbPort, kbCable } });
      });
    };

    // ---- cables and charging
    const padFloor = (x: number, z: number) => (Math.abs(x - PAD_AT[0]) < PAD[0] / 2 && Math.abs(z - PAD_AT[2]) < PAD[1] / 2 ? MAT_T : 0);
    const mouseCable = new Cable(padFloor), kbCable = new Cable(padFloor, '#101012');
    world.add(mouseCable.group, kbCable.group);
    // A ring of light spreads over the pad from the device when charging starts.
    const rippleMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const ripple = (r: number) => { const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.84, r, 96), rippleMat.clone()); m.rotation.x = -Math.PI / 2; m.visible = false; world.add(m); return m; };
    const hot = { kb: 0, mouse: 0 };
    const charge = {
      mouse: { on: 0, since: -1e9, ring: ripple(0.1) },
      kb: { on: 0, since: -1e9, ring: ripple(0.32) },
    };
    mouseCable.onHome = () => { charge.mouse.since = performance.now(); };
    kbCable.onHome = () => { charge.kb.since = performance.now(); };
    const pose = (rig: THREE.Object3D, at: THREE.Vector3, dir: V3, far: V3) => {
      rig.updateMatrixWorld();
      return { port: rig.localToWorld(at.clone()), dir: new THREE.Vector3(...dir).transformDirection(rig.matrixWorld), far: new THREE.Vector3(...far) };
    };
    const mousePortAt = new THREE.Vector3();
    let lastStep = performance.now();

    // Live lighting from the engine, unless the page shows fixed colours.
    let frame: number[] | null = null;
    const offFrame = onFrame(f => { frame = f; dirty = true; });
    const paintKeys = (now: number) => {
      const { props: p, scene: s } = live.current;
      const fixed = s?.keyColors;
      const here = kbHere;
      // A keyboard the app cannot drive shows its own default: spectrum cycling.
      const own = kbModel === 'deathstalker';
      p.layout.forEach((k, i) => {
        const part = keys.get(k.id); if (!part) return;
        const c: Rgb = own ? spectrumAt(k.x, now) : fixed ? (fixed[k.id] ?? [0, 0, 0]) : frame ? [frame[i * 3] ?? 0, frame[i * 3 + 1] ?? 0, frame[i * 3 + 2] ?? 0] : [0, 0, 0];
        ledColor(c, tmp).multiplyScalar(here);
        part.legend.emissive.copy(tmp);
        // Glows add up before tone mapping (depth-of-field pass), so they need far less than the colour itself.
        (part.glow.material as THREE.MeshBasicMaterial).color.copy(tmp).multiplyScalar(GLOW);
        const usable = s?.onKey && s.usable ? s.usable(k.id) : true;
        part.legend.emissiveIntensity = usable ? 1.7 : 0.4;
        if (s?.marked?.includes(k.id)) part.legend.emissive.lerp(new THREE.Color('#7db2ff'), 0.5);
      });
      bankMats.forEach((m, b) => m.emissive.copy(b === 3 ? (p.recording ? tmp.set('#ff3b3b') : black) : b === p.bank ? tmp.set('#fff34d') : tmp.set('#2a2a2c')).multiplyScalar(here));
      // LIGHTSPEED or Bluetooth button: lit for the link in use, the other one dark.
      for (const [id, link] of [['lightspeed', 'Lightspeed'], ['bluetooth', 'Bluetooth']] as const) {
        const m = linkMats[id]; if (!m) continue;
        m.emissiveIntensity = (p.kbLink === link ? 2.4 : 0.04) * here;
      }
    };

    // ---- camera, placement, animation
    let curView: View | null = null, from: View | null = null, to: View | null = null, t0 = 0, lastView = '';
    let drag: { x: number; y: number; paint: boolean; last: string } | null = null;
    let rect = { x: 0, y: 0, w: 0, h: 0 }, shown = 0, sizeKey = '', slotEl: HTMLElement | null = null, glideAt = 0;
    const v = new THREE.Vector3();
    const spotPoint = (sp: Spot, out: THREE.Vector3) => {
      if (sp.key && keys.get(sp.key)) { const k = keys.get(sp.key)!; return out.set(k.center.x, k.center.y + k.size.y / 2, k.center.z).applyMatrix4(kbRig.matrixWorld); }
      if (sp.at && sp.on === 'world') return out.set(...sp.at);
      if (sp.at) return out.set(...sp.at).applyMatrix4(mouseRig.matrixWorld);
      return out.set(0, 0, 0);
    };
    // Callouts: dots on their points, labels in a column beside them, never overlapping.
    const GAP = 10, MARGIN = 14, REACH = 64;
    const layoutSpots = (spots: Spot[], w: number, h: number) => {
      const pts = spots.map(sp => { spotPoint(sp, v).project(cam); const n = tags.current.get(sp.id); return { sp, n, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }; }).filter(p => p.n);
      for (const p of pts.filter(p => p.sp.side === 't')) {
        const n = p.n!, tag = n.querySelector('.tag') as HTMLElement, dot = n.querySelector('.dot') as HTMLElement, line = lines.current.get(p.sp.id);
        const tw = tag.offsetWidth || 160, th = tag.offsetHeight || 54;
        const x = Math.max(MARGIN, Math.min(w - MARGIN - tw, p.x - tw / 2)), y = Math.max(MARGIN, p.y - REACH - th);
        tag.style.transform = `translate(${x}px, ${y}px)`;
        dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
        line?.setAttribute('d', `M${p.x} ${y + th}V${p.y}`);
      }
      for (const side of ['l', 'r'] as const) {
        const g = pts.filter(p => p.sp.side === side).sort((a, b) => a.y - b.y);
        if (!g.length) continue;
        const edge = side === 'l' ? Math.min(...g.map(p => p.x)) - REACH : Math.max(...g.map(p => p.x)) + REACH;
        const hs = g.map(p => (p.n!.querySelector('.tag') as HTMLElement).offsetHeight || 54);
        const ys: number[] = [];
        g.forEach((p, i) => { ys[i] = Math.max(p.y - hs[i] / 2, i ? ys[i - 1] + hs[i - 1] + GAP : MARGIN); });
        const over = ys[ys.length - 1] + hs[hs.length - 1] - (h - MARGIN);
        // Too low: lift the column from the bottom up, then never above the top edge.
        if (over > 0) {
          ys[ys.length - 1] -= over;
          for (let i = ys.length - 1; i > 0; i--) ys[i - 1] = Math.min(ys[i - 1], ys[i] - hs[i - 1] - GAP);
          if (ys[0] < MARGIN) { const d = MARGIN - ys[0]; for (let i = 0; i < ys.length; i++) ys[i] += d; }
        }
        g.forEach((p, i) => {
          const n = p.n!, tag = n.querySelector('.tag') as HTMLElement, dot = n.querySelector('.dot') as HTMLElement, line = lines.current.get(p.sp.id);
          const tw = tag.offsetWidth || 160;
          const x = side === 'l' ? Math.max(MARGIN, edge - tw) : Math.min(w - MARGIN - tw, edge);
          tag.style.transform = `translate(${x}px, ${ys[i]}px)`;
          dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
          const ex = side === 'l' ? x + tw : x, ey = ys[i] + hs[i] / 2, kx = ex + (side === 'l' ? 14 : -14);
          line?.setAttribute('d', `M${ex} ${ey}H${kx}L${p.x} ${p.y}`);
        });
      }
    };
    // HTML pinned to points of the desk: any [data-at="x,y,z"] in the slot's parent, placed each frame.
    const pinOverlays = (el: HTMLElement | null, box: { x: number; y: number; w: number; h: number }) => {
      const host = el?.parentElement; if (!host) return;
      const hb = host.getBoundingClientRect();
      host.querySelectorAll<HTMLElement>('[data-at]').forEach(n => {
        const a = n.dataset.at!.split(',').map(Number) as V3;
        v.set(...a).project(cam);
        const x0 = ((v.x + 1) / 2) * box.w;
        // data-w: the element's width in metres on the desk, so it scales with the view.
        if (n.dataset.w) { v.set(a[0] + +n.dataset.w, a[1], a[2]).project(cam); n.style.width = (((v.x + 1) / 2) * box.w - x0).toFixed(1) + 'px'; v.set(...a).project(cam); }
        n.style.left = (box.x - hb.left + x0).toFixed(1) + 'px';
        n.style.top = (box.y - hb.top + ((1 - v.y) / 2) * box.h).toFixed(1) + 'px';
      });
    };
    // Points hidden behind a device get a faint dot; checked once the camera rests.
    let occAt = '';
    const ray = new THREE.Raycaster();
    const occlusion = (spots: Spot[]) => {
      for (const sp of spots) {
        const n = tags.current.get(sp.id); if (!n) continue;
        spotPoint(sp, v); const d = v.distanceTo(cam.position);
        ray.set(cam.position, v.clone().sub(cam.position).normalize()); ray.far = d;
        const hit = ray.intersectObjects(sp.key ? kbMeshes : mouseMeshes, false)[0];
        n.classList.toggle('behind', !!hit && hit.distance < d - 0.004);
      }
    };

    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const { props: p, scene: s, el, ver } = live.current;
      const dt = Math.min(50, now - lastStep); lastStep = now;
      if (p.mouseModel !== mouseModel) setMouse(p.mouseModel);
      if (p.kbModel !== kbModel) setKb(p.kbModel);
      if (ver !== seen) { seen = ver; dirty = true; }
      // Follow the slot of the page on screen; fade out when no page wants the desk.
      const r = el?.getBoundingClientRect();
      const want = r && r.width > 2 ? 1 : 0;
      if (el !== slotEl) { slotEl = el; glideAt = now; }
      if (r && want) {
        // Glide only right after the page changed; otherwise stick to the slot (scrolling, resizing).
        const k = shown < 0.02 || now - glideAt > 700 ? 1 : 0.2;
        rect = { x: rect.x + (r.left - rect.x) * k, y: rect.y + (r.top - rect.y) * k, w: rect.w + (r.width - rect.w) * k, h: rect.h + (r.height - rect.h) * k };
        if (Math.abs(r.left - rect.x) + Math.abs(r.width - rect.w) + Math.abs(r.top - rect.y) + Math.abs(r.height - rect.h) < 1) rect = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      shown += (want - shown) * 0.18;
      host.style.opacity = shown.toFixed(3);
      host.style.visibility = shown < 0.01 ? 'hidden' : 'visible';
      host.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
      host.style.width = rect.w + 'px'; host.style.height = rect.h + 'px';
      // Clip to the scrolling area the slot lives in, so a scrolled page never draws over the header.
      const sp = (el?.closest('.scroll, main') as HTMLElement | null)?.getBoundingClientRect();
      if (sp) {
        const t = Math.max(0, sp.top - rect.y), l = Math.max(0, sp.left - rect.x), b = Math.max(0, rect.y + rect.h - sp.bottom), rr = Math.max(0, rect.x + rect.w - sp.right);
        host.style.clipPath = `inset(${t}px ${rr}px ${b}px ${l}px)`;
      }
      if (shown < 0.01 || !s) return;
      const sk = `${Math.round(rect.w)}x${Math.round(rect.h)}`;
      if (sk !== sizeKey) { sizeKey = sk; renderer.setSize(Math.max(1, Math.round(rect.w)), Math.max(1, Math.round(rect.h)), false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(Math.max(1, Math.round(rect.w)), Math.max(1, Math.round(rect.h))); cam.aspect = rect.w / Math.max(1, rect.h); cam.updateProjectionMatrix(); dirty = true; }

      const vw = JSON.stringify(s.view);
      if (!curView) { curView = from = to = s.view; lastView = vw; }
      if (vw !== lastView) { from = curView; to = s.view; t0 = now; lastView = vw; }
      const k = Math.min(1, (now - t0) / FLY_MS);
      const moving = k < 1;
      // A view with `fit` gets the distance that fits that width and depth in the slot.
      const vf = Math.tan(rad(cam.fov / 2)), hf = vf * cam.aspect;
      const fitted = (x: View): View => (x.fit ? { ...x, dist: Math.max(x.fit[0] / 2 / hf, x.fit[1] / 2 / vf) } : x);
      curView = mixView(fitted(from!), fitted(to!), glide(k));
      const view = curView;
      cam.position.copy(camPos(view)); cam.lookAt(...view.target);
      lights.rotation.y = rad(view.az - 20);

      // Arrival and departure of each device.
      const mGoal = p.mouseHere ? 1 : 0, kGoal = p.kbHere ? 1 : 0;
      const settling = Math.abs(mGoal - mouseHere) > 0.002 || Math.abs(kGoal - kbHere) > 0.002;
      // Both stay on the desk; connecting one turns its spot and its lights on.
      mouseHere += (mGoal - mouseHere) * 0.09;
      kbHere += (kGoal - kbHere) * 0.09;
      const mh = ease(Math.max(0, Math.min(1, mouseHere))), kh = ease(Math.max(0, Math.min(1, kbHere)));
      const litGoal = s.lit === false ? 0 : 1, lighting = Math.abs(litGoal - lit) > 0.002;
      lit += (litGoal - lit) * 0.08;
      // The device being pointed at gets more light.
      const hk = s.hot === 'keyboard' ? 1 : 0, hm = s.hot === 'mouse' ? 1 : 0;
      hot.kb += (hk - hot.kb) * 0.16; hot.mouse += (hm - hot.mouse) * 0.16;
      const heating = Math.abs(hk - hot.kb) + Math.abs(hm - hot.mouse) > 0.003;
      kbSpot.intensity = SPOT.kb * kh * lit * (1 + 0.8 * hot.kb); mouseSpot.intensity = SPOT.mouse * mh * lit * (1 + 0.8 * hot.mouse);
      for (const l of padSpots) l.intensity = PAD_LIGHT * lit;
      paintMouse(p.mouseColor);
      // Charging: the plug goes in, a ring of light spreads over the pad, then the device breathes green.
      let cables = false;
      const breathe = (since: number) => (now - since < 900 ? 0 : 0.55 + 0.45 * Math.sin((now - since - 900) / 520));
      const mPort = PORTS[p.mouseModel];
      if (mPort && mPort.at !== 'node') {
        mouseCable.set(p.mouseCable && mGoal > 0, now);
        mousePortAt.set(...mPort.at);
        cables = mouseCable.update(now, dt, pose(mouseRig, mousePortAt, mPort.dir, [MOUSE_AT[0] + 0.06, 0, -0.5]), p.mouseCharging ? breathe(charge.mouse.since) : 0) || cables;
      } else {
        mouseCable.set(false, now);
        cables = mouseCable.update(now, dt, pose(mouseRig, mousePortAt, [0, 0, 1], [MOUSE_AT[0] + 0.06, 0, -0.5]), 0) || cables;
      }
      kbCable.set(p.kbCable && kGoal > 0 && kbPort.ok, now);
      if (kbPort.ok || kbCable.group.visible) {
        const pa = kbRig.localToWorld(kbPort.at.clone());
        cables = kbCable.update(now, dt, pose(kbRig, kbPort.at, PORTS[p.kbModel]?.dir ?? [0, 0, -1], [pa.x + 0.08, 0, -0.55]), p.kbCharging ? breathe(charge.kb.since) : 0) || cables;
      }
      const rings: [typeof charge.mouse, boolean, THREE.Vector3, number][] = [
        [charge.mouse, p.mouseCharging && p.mouseCable, mouseRig.position, mh], [charge.kb, p.kbCharging && p.kbCable, new THREE.Vector3(KB_AT[0], 0, KB_AT[2] + 0.01), kh]];
      for (const [c, on, at, here] of rings) {
        const t = (now - c.since) / 1400;
        const show = on && t >= 0 && t < 1;
        c.ring.visible = show;
        if (show) {
          c.ring.position.set(at.x, MAT_T + 0.0004, at.z); c.ring.scale.setScalar(0.35 + t * 1.4);
          // Full strength even while the device is still fading in (a device found charging at start-up).
          (c.ring.material as THREE.MeshBasicMaterial).color.setRGB(0.1, 0.9, 0.35).multiplyScalar((1 - t) * (1 - t) * 1.4 * Math.max(here, 0.85));
          cables = true;
        }
      }
      const mb = p.mouseCharging && p.mouseCable ? breathe(charge.mouse.since) : 0;
      for (const m of ledMats) { m.emissive.set(mb > 0 ? '#3dff6a' : '#ffffff'); m.emissiveIntensity = mb > 0 ? 0.6 + 2.6 * mb : 1.0 * mh * mGoal; }
      const battery = linkMats.battery as unknown as THREE.MeshBasicMaterial | undefined;
      if (battery) battery.color.setRGB(0.05, 0.85, 0.25).multiplyScalar(p.kbCharging ? breathe(charge.kb.since) * kh : 0);
      if (mb > 0 || (p.kbCharging && battery) || kbModel === 'deathstalker') { cables = true; dirty = true; }
      printPad(s.padText ?? []);
      print.visible = !!s.padText?.length;
      // Gesture help: hold, then move up, right, down, left.
      let nudging = false;
      if (s.nudge) {
        const ph = (now / 900) % 4, d = Math.floor(ph), f = Math.sin((ph - d) * Math.PI) * 0.012;
        const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][d];
        mouseRig.position.set(MOUSE_AT[0] + dir[0] * f, MOUSE_AT[1], MOUSE_AT[2] + dir[1] * f); nudging = true;
      } else if (mouseRig.position.x !== MOUSE_AT[0] || mouseRig.position.z !== MOUSE_AT[2]) { mouseRig.position.set(...MOUSE_AT); nudging = true; }
      // Pressed keys sink.
      let pressing = false;
      keys.forEach((kp, id) => {
        const goal = p.pressed.includes(id) ? 1 : 0;
        if (Math.abs(goal - kp.down) > 0.01) { kp.down += (goal - kp.down) * 0.45; kp.node.position.y = kp.y - kp.down * 0.0018; pressing = true; }
      });
      if (dirty || settling || pressing) paintKeys(now);
      pinOverlays(el, rect);
      if (!(dirty || moving || drag || settling || pressing || lighting || nudging || cables || heating || shown < 0.99 || rect.w !== r?.width)) return;
      dirty = false; lastDraw = now;
      composer.render();
      layoutSpots(s.spots ?? [], rect.w, rect.h);
      const key = !moving && !drag ? `${lastView}|${(s.spots ?? []).map(q => q.id).join()}|${mh > 0.99}` : '';
      if (key && key !== occAt) { occAt = key; occlusion(s.spots ?? []); }
    };
    raf = requestAnimationFrame(step);

    // ---- input
    const cv = renderer.domElement;
    const ndc = (e: PointerEvent | MouseEvent) => { const r = cv.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
    const keyAt = (e: PointerEvent) => {
      ray.setFromCamera(ndc(e), cam); ray.far = 10;
      const hit = ray.intersectObjects(kbMeshes, false)[0];
      for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) if (keys.has(o.name)) return o.name;
      return '';
    };
    const down = (e: PointerEvent) => {
      const s = live.current.scene;
      const id = s?.onKey ? keyAt(e) : '';
      const paint = !!id && (!s!.usable || s!.usable(id));
      drag = { x: e.clientX, y: e.clientY, paint, last: id };
      if (paint) s!.onKey!(id, false);
      cv.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const s = live.current.scene;
      if (!drag) {
        // Hover: a hand over things that can be clicked.
        // A hand over things that can be clicked; the view itself never moves under the mouse.
        const id = s?.onKey ? keyAt(e) : '';
        let hand = !!id && (!s!.usable || s!.usable(id));
        let over = '';
        if (!hand && (s?.onDevice || s?.onPick)) {
          ray.setFromCamera(ndc(e), cam); ray.far = 10;
          const hit = ray.intersectObjects(s.onDevice ? [...mouseMeshes, ...kbMeshes] : mouseMeshes, false)[0];
          hand = !!hit; if (hit && s.onDevice) over = mouseMeshes.includes(hit.object as THREE.Mesh) ? 'mouse' : 'keyboard';
        }
        if (over !== hovering) { hovering = over; s?.onHover?.((over || null) as 'keyboard' | 'mouse' | null); }
        cv.style.cursor = hand ? 'pointer' : 'default';
        return;
      }
      if (drag.paint) {
        const id = keyAt(e);
        if (id && id !== drag.last && (!s?.usable || s.usable(id))) { drag.last = id; s?.onKey?.(id, true); }
      }
    };
    const up = (e: PointerEvent) => {
      const d = drag; drag = null;
      if (!d || d.paint || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
      const s = live.current.scene; if (!s) return;
      const p = ndc(e); ray.setFromCamera(p, cam); ray.far = 10;
      const mh = ray.intersectObjects(mouseMeshes, false)[0], kh = ray.intersectObjects(kbMeshes, false)[0];
      const onMouse = mh && (!kh || mh.distance < kh.distance);
      if (onMouse && location.search.includes('pick')) { const l = mouseRig.worldToLocal(mh.point.clone()); console.log('pick', [l.x, l.y, l.z].map(n => +n.toFixed(4))); return; }
      if (s.onDevice && (mh || kh)) { s.onDevice(onMouse ? 'mouse' : 'keyboard'); return; }
      if (!onMouse || !s.onPick) return;
      // A click on the mouse picks the nearest callout point on screen.
      const r = cv.getBoundingClientRect();
      let best = '', bd = 1e9;
      for (const sp of s.spots ?? []) {
        if (sp.key) continue;
        spotPoint(sp, v).project(cam);
        const dd = Math.hypot((v.x - p.x) * r.width, (v.y - p.y) * r.height);
        if (dd < bd) { bd = dd; best = sp.id; }
      }
      if (best && bd < 160) s.onPick(best);
    };
    let hovering = '';
    const leave = () => { if (hovering) { hovering = ''; live.current.scene?.onHover?.(null); } };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointerleave', leave);
    return () => {
      dead = true; cancelAnimationFrame(raf); offFrame(); mouseCable.dispose(); kbCable.dispose();
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointerleave', leave);
      pm.dispose(); composer.dispose(); renderer.dispose(); cv.remove();
    };
  }, []);

  const spots = scene?.spots ?? [];
  return (
    <div ref={box} className={'stage3d-layer m3d' + (ready ? ' ready' : '')} aria-hidden={!scene}>
      {ready && <svg className="m3d-lines" aria-hidden="true">{spots.map(sp => <path key={sp.id} className={scene?.selected === sp.id ? 'sel' : ''} ref={n => { if (n) lines.current.set(sp.id, n); else lines.current.delete(sp.id); }} />)}</svg>}
      {ready && spots.map(sp => (
        <div key={sp.id} ref={n => { if (n) tags.current.set(sp.id, n); else tags.current.delete(sp.id); }} className={'m3d-spot ' + sp.side + (scene?.selected === sp.id ? ' sel' : '') + (props.pressed.includes(sp.id) || (sp.key && props.pressed.includes(sp.key)) ? ' down' : '')}>
          <i className="dot" />
          <button className="tag" onClick={() => scene?.onPick?.(sp.id)} aria-pressed={scene?.selected === sp.id}>
            {sp.icon}<span><b>{sp.title}</b>{sp.lines.map((l, i) => <small key={i}>{l}</small>)}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
