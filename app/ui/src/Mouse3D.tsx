// Real-time MX Master 3 from the Blender export in public/models/mx-master-3 (not in the public
// repo: it comes from a third-party model). When the files are missing, `hasModel` is false and
// the app keeps the hand-drawn SVG.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

export type MouseColor = 'midgrey' | 'graphite';
type V3 = [number, number, number];
/** Camera around `target`: azimuth from the front (+z), elevation, distance, all in degrees / metres. */
export interface View { target: V3; az: number; el: number; dist: number }
export interface Spot { id: string; at: V3; side: 'l' | 'r'; title: string; lines: ReactNode[]; icon?: ReactNode }

const BASE = 'models/mx-master-3/';

// sRGB colours of the two finishes, measured by eye against the real mice.
const COLORS: Record<MouseColor, { shell: string; base: string; mark: string; wheel: string; wheelRough: number; feet: string; gap: string }> = {
  midgrey: { shell: '#9a9ca0', base: '#c3c5c8', mark: '#eceded', wheel: '#c9cbce', wheelRough: 0.26, feet: '#2a2a2a', gap: '#1d1d1f' },
  graphite: { shell: '#2e2f32', base: '#1c1d1f', mark: '#8e9095', wheel: '#5a5c61', wheelRough: 0.3, feet: '#151515', gap: '#0b0b0c' },
};

// ---- shared assets ------------------------------------------------------------------------

let assets: Promise<{ scene: THREE.Group; masks: Record<string, HTMLImageElement> } | null> | null = null;
const img = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
function load() {
  assets ??= (async () => {
    try {
      const gltf = await new GLTFLoader().loadAsync(BASE + 'mx-master-3.glb');
      const [bottom, logo, wave, points, ao] = await Promise.all(['bottom.png', 'logo.png', 'wave.jpg', 'points.png', 'ao.jpg'].map(f => img(BASE + f)));
      return { scene: gltf.scene, masks: { bottom, logo, wave, points, ao } };
    } catch { return null; }
  })();
  return assets;
}
/** Whether the 3D files are there; resolves once. */
export function useHasModel() {
  const [has, set] = useState<boolean | null>(null);
  useEffect(() => { let live = true; load().then(a => live && set(!!a)); return () => { live = false; }; }, []);
  return has;
}

/** Mask tinted: `under` where the mask is black, `over` where it is white. */
function tinted(mask: HTMLImageElement, under: string, over: string) {
  const c = document.createElement('canvas'); c.width = mask.width; c.height = mask.height;
  const g = c.getContext('2d')!; g.drawImage(mask, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  const a = new THREE.Color(under), b = new THREE.Color(over);
  const [ar, ag, ab] = [a.r, a.g, a.b].map(v => v * 255), [br, bg, bb] = [b.r, b.g, b.b].map(v => v * 255);
  for (let i = 0; i < p.length; i += 4) { const m = p[i] / 255; p[i] = ar + (br - ar) * m; p[i + 1] = ag + (bg - ag) * m; p[i + 2] = ab + (bb - ab) * m; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function plain(i: HTMLImageElement) {
  const t = new THREE.Texture(i); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
const matCache = new Map<MouseColor, Record<string, THREE.MeshPhysicalMaterial>>();
function materials(color: MouseColor, masks: Record<string, HTMLImageElement>) {
  let m = matCache.get(color);
  if (m) return m;
  const c = COLORS[color];
  // Ambient occlusion baked in Cycles, on the model's second UV set.
  const ao = plain(masks.ao); ao.channel = 1; ao.wrapS = ao.wrapT = THREE.ClampToEdgeWrapping;
  const P = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ aoMap: ao, aoMapIntensity: 1, ...o });
  m = {
    Base: P({ map: tinted(masks.bottom, c.base, c.mark), roughness: 0.5 }),
    Shell: P({ map: tinted(masks.logo, c.shell, c.mark), roughness: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.4, bumpMap: plain(masks.wave), bumpScale: 0.6 }),
    Feet: P({ color: c.feet, roughness: 0.22 }),
    Wheel: P({ color: c.wheel, metalness: 1, roughness: c.wheelRough, anisotropy: 0.6 }),
    LED: P({ color: '#1d8f0c', emissive: '#3dff1f', emissiveIntensity: 2.2 }),
    Sensor: P({ color: '#030304', roughness: 0.05 }),
    Switch: P({ color: '#3f8f1c', roughness: 0.4 }),
    Detail: P({ color: c.gap, roughness: 0.55, bumpMap: plain(masks.points), bumpScale: 1.2 }),
  };
  matCache.set(color, m);
  return m;
}

// ---- view ---------------------------------------------------------------------------------

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const rad = THREE.MathUtils.degToRad;
function camPos(v: View) {
  const e = rad(v.el), a = rad(v.az);
  return new THREE.Vector3(v.target[0] + v.dist * Math.cos(e) * Math.sin(a), v.target[1] + v.dist * Math.sin(e), v.target[2] + v.dist * Math.cos(e) * Math.cos(a));
}
const mixView = (a: View, b: View, t: number): View => ({
  target: a.target.map((x, i) => x + (b.target[i] - x) * t) as V3, az: a.az + (b.az - a.az) * t, el: a.el + (b.el - a.el) * t, dist: a.dist + (b.dist - a.dist) * t,
});

/**
 * The mouse in 3D. `view` changes glide the camera there; `spots` are callouts pinned to points
 * on the mouse; `present` false plays the disconnect animation, true the arrival.
 */
export function Mouse3D({ color, view, spots = [], selected, pressed = [], onPick, present = true, idle, interactive = true, className }: {
  color: MouseColor; view: View; spots?: Spot[]; selected?: string; pressed?: string[]; onPick?: (id: string) => void; present?: boolean; idle?: boolean;
  /** False for a picture inside a button: no turning, no picking. */
  interactive?: boolean; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const lines = useRef(new Map<string, SVGPathElement>());
  const st = useRef({ view, present, color, idle, spots });
  st.current = { view, present, color, idle, spots };
  const api = useRef<{ setColor: (c: MouseColor) => void } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = box.current!;
    let dead = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 0.3;
    // Same set as the Cycles studio in 3d/work: soft key, strong cool rim from behind, warm kicker
    // on the thumb side, a thin strip for the long highlight. Blender (x, y, z) is (x, z, -y) here.
    RectAreaLightUniformsLib.init();
    // The set turns with the camera (it was lit for a camera at azimuth 40), so the rim stays behind.
    const lights = new THREE.Group(); scene.add(lights);
    const area = (color: string, power: number, w: number, h: number, at: V3) => {
      const l = new THREE.RectAreaLight(color, power, w, h); l.position.set(...at); l.lookAt(0, 0.02, 0); lights.add(l); return l;
    };
    area('#fffaf2', 9, 0.3, 0.18, [-0.18, 0.42, 0.22]);
    area('#c7dbff', 30, 0.22, 0.05, [0.05, 0.16, -0.42]);
    area('#ffe2c2', 6, 0.12, 0.3, [0.34, 0.06, 0.02]);
    area('#ffffff', 5, 0.4, 0.02, [0.0, 0.3, 0.05]);
    const key = new THREE.DirectionalLight('#ffffff', 0.35); key.position.set(-0.2, 0.5, 0.25); lights.add(key);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.005, 5);
    const rig = new THREE.Group(); scene.add(rig);
    // Soft contact shadow: a radial gradient on a plane under the mouse.
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sg = sc.getContext('2d')!; const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.18), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.0004; rig.add(shadow);

    let meshes: THREE.Mesh[] = [];
    let masks: Record<string, HTMLImageElement> | null = null;
    const paint = (c: MouseColor) => {
      if (!masks) return;
      const m = materials(c, masks);
      for (const mesh of meshes) {
        const list = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(x => m[x.name.replace(/\.\d+$/, '')] ?? x);
        mesh.material = list.length === 1 ? list[0] : list;
      }
    };
    api.current = { setColor: paint };
    load().then(a => {
      if (dead || !a) return;
      masks = a.masks;
      const model = a.scene.clone(true);
      model.traverse(o => { if ((o as THREE.Mesh).isMesh) { const m = o as THREE.Mesh; m.material = Array.isArray(m.material) ? m.material.map(x => x) : m.material; meshes.push(m); } });
      // The clone shares placeholder materials; keep their names to map them.
      paint(st.current.color);
      rig.add(model);
      setReady(true);
    });

    // Camera: glides from the current view to the asked one.
    let cur: View = st.current.view, from = cur, to = cur, t0 = 0, last = JSON.stringify(cur);
    // Arrival / departure: 0 = gone, 1 = here.
    let here = 0, hereGoal = st.current.present ? 1 : 0;
    let drag: { x: number; y: number; az: number; el: number } | null = null, orbit = { az: 0, el: 0 }, orbitBack = 0;
    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(size); ro.observe(el); size();

    const v = new THREE.Vector3();
    // Callouts: the dot sits on its point; the labels of each side stand in a column next to the
    // mouse, in the order of their dots, pushed apart so they never overlap, with a line to the dot.
    const GAP = 10, MARGIN = 14, REACH = 46;
    const layout = (spots: Spot[], w: number, h: number) => {
      const pts = spots.map(sp => {
        v.set(...sp.at).applyMatrix4(rig.matrixWorld).project(cam);
        const n = tags.current.get(sp.id);
        return { sp, n, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
      }).filter(p => p.n);
      for (const side of ['l', 'r'] as const) {
        const g = pts.filter(p => p.sp.side === side).sort((a, b) => a.y - b.y);
        if (!g.length) continue;
        const edge = side === 'l' ? Math.min(...g.map(p => p.x)) - REACH : Math.max(...g.map(p => p.x)) + REACH;
        const hs = g.map(p => (p.n!.querySelector('.tag') as HTMLElement).offsetHeight || 54);
        const ys: number[] = [];
        g.forEach((p, i) => { ys[i] = Math.max(p.y - hs[i] / 2, i ? ys[i - 1] + hs[i - 1] + GAP : MARGIN); });
        // Too low: slide the whole column up, keeping the gaps.
        const over = ys[ys.length - 1] + hs[hs.length - 1] - (h - MARGIN);
        if (over > 0) for (let i = ys.length - 1; i >= 0; i--) { ys[i] -= over; if (i && ys[i] < ys[i - 1] + hs[i - 1] + GAP) ys[i - 1] = ys[i] - hs[i - 1] - GAP; }
        g.forEach((p, i) => {
          const n = p.n!, tag = n.querySelector('.tag') as HTMLElement, dot = n.querySelector('.dot') as HTMLElement, line = lines.current.get(p.sp.id);
          const tw = tag.offsetWidth || 160;
          const x = side === 'l' ? Math.max(MARGIN, edge - tw) : Math.min(w - MARGIN - tw, edge);
          tag.style.transform = `translate(${x}px, ${ys[i]}px)`;
          dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
          const ex = side === 'l' ? x + tw : x, ey = ys[i] + hs[i] / 2;
          const kx = ex + (side === 'l' ? 14 : -14);
          line?.setAttribute('d', `M${ex} ${ey}H${kx}L${p.x} ${p.y}`);
        });
      }
    };
    // Points behind the mouse get a faint dot. Checked once the camera rests (the mesh is large).
    let occAt = '';
    const ray = new THREE.Raycaster(), wp = new THREE.Vector3();
    const occlusion = (spots: Spot[]) => {
      for (const sp of spots) {
        const n = tags.current.get(sp.id); if (!n) continue;
        wp.set(...sp.at).applyMatrix4(rig.matrixWorld);
        const d = wp.distanceTo(cam.position);
        ray.set(cam.position, wp.clone().sub(cam.position).normalize()); ray.far = d;
        const hit = ray.intersectObjects(meshes, false)[0];
        n.classList.toggle('behind', !!hit && hit.distance < d - 0.004);
      }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = st.current, want = JSON.stringify(s.view);
      if (want !== last) { from = cur; to = s.view; t0 = now; last = want; orbitBack = now; }
      const k = Math.min(1, (now - t0) / 950);
      cur = mixView(from, to, ease(k));
      if (!drag && orbitBack && now - orbitBack > 2500) { orbit.az *= 0.9; orbit.el *= 0.9; }
      const wob = s.idle ? Math.sin(now / 2600) * 6 : 0;
      const shown = { ...cur, az: cur.az + orbit.az + wob, el: Math.max(5, Math.min(89, cur.el + orbit.el)) };
      cam.position.copy(camPos(shown)); cam.lookAt(...shown.target);
      lights.rotation.y = rad(shown.az - 40);
      // Arrival: drops in and turns into place; departure: tilts away and sinks.
      hereGoal = s.present ? 1 : 0;
      here += (hereGoal - here) * (hereGoal > here ? 0.06 : 0.08);
      const h = ease(Math.max(0, Math.min(1, here)));
      rig.position.y = (1 - h) * (s.present ? 0.03 : -0.01);
      rig.rotation.y = (1 - h) * rad(s.present ? -50 : 25);
      rig.rotation.z = (1 - h) * rad(s.present ? 0 : -12);
      el.style.setProperty('--here', h.toFixed(3));
      if (masks) { const led = materials(s.color, masks).LED; led.emissiveIntensity = s.present ? 2.2 * h : 0; }
      renderer.render(scene, cam);
      layout(s.spots, el.clientWidth, el.clientHeight);
      const key = k >= 1 && !drag && meshes.length ? `${last}|${orbit.az.toFixed(1)}|${orbit.el.toFixed(1)}|${s.spots.map(p => p.id).join()}|${h > 0.99}` : '';
      if (key && key !== occAt) { occAt = key; occlusion(s.spots); }
    };
    raf = requestAnimationFrame(frame);

    const cv = renderer.domElement;
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, az: orbit.az, el: orbit.el }; cv.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!drag) return; orbit = { az: drag.az - (e.clientX - drag.x) * 0.35, el: Math.max(-40, Math.min(40, drag.el + (e.clientY - drag.y) * 0.25)) }; };
    const up = (e: PointerEvent) => {
      const moved = drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4; drag = null; orbitBack = performance.now();
      if (moved) return;
      // A click on the mouse picks the nearest callout point on screen; with ?pick it also logs the point.
      const r = cv.getBoundingClientRect(), p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(p, cam);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (hit && location.search.includes('pick')) {
        const l = rig.worldToLocal(hit.point.clone());
        console.log('pick', [l.x, l.y, l.z].map(n => +n.toFixed(4)));
        return;
      }
      if (!hit || !onPickRef.current) return;
      let best = '', bd = 1e9;
      for (const sp of st.current.spots) {
        const q = new THREE.Vector3(...sp.at).applyMatrix4(rig.matrixWorld).project(cam);
        const d = Math.hypot((q.x - p.x) * r.width, (q.y - p.y) * r.height);
        if (d < bd) { bd = d; best = sp.id; }
      }
      if (best && bd < 120) onPickRef.current(best);
    };
    const reset = () => { orbit = { az: 0, el: 0 }; };
    if (interactive) { cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('dblclick', reset); }
    else cv.style.pointerEvents = 'none';
    return () => {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('dblclick', reset);
      pm.dispose(); renderer.dispose(); cv.remove(); api.current = null;
    };
  }, []);
  const onPickRef = useRef(onPick); onPickRef.current = onPick;
  useEffect(() => { api.current?.setColor(color); }, [color]);

  return (
    <div ref={box} className={'m3d' + (ready ? ' ready' : '') + (present ? '' : ' away') + (className ? ' ' + className : '')}>
      {ready && <svg className="m3d-lines" aria-hidden="true">{spots.map(sp => <path key={sp.id} className={selected === sp.id ? 'sel' : ''} ref={n => { if (n) lines.current.set(sp.id, n); else lines.current.delete(sp.id); }} />)}</svg>}
      {ready && spots.map(sp => (
        <div key={sp.id} ref={n => { if (n) tags.current.set(sp.id, n); else tags.current.delete(sp.id); }} className={'m3d-spot ' + sp.side + (selected === sp.id ? ' sel' : '') + (pressed.includes(sp.id) ? ' down' : '')}>
          <i className="dot" />
          <button className="tag" onClick={() => onPick?.(sp.id)} aria-pressed={selected === sp.id}>
            {sp.icon}<span><b>{sp.title}</b>{sp.lines.map((l, i) => <small key={i}>{l}</small>)}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
