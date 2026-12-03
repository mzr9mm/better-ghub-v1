// A charging cable that hangs from a device's port: a rope of points under gravity (Verlet), with a
// little bending stiffness so it curls instead of folding, friction where it lies on the desk, and a
// plug that slides into the port. When the port moves (the mouse nudges, the cable plugs in) the rope
// lags behind and settles, which is what makes it look like a real cable.
import * as THREE from 'three';

const N = 30;                 // points along the rope
const R = 0.0019;             // cable radius (m)
const PLUG: [number, number, number] = [0.0085, 0.0045, 0.019];   // housing width, height, length
const TRAVEL = 0.055;         // how far out the plug starts before it slides in
const IN_MS = 750, OUT_MS = 450;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
/** A small overshoot at the end of the slide, like a plug clicking home. */
const click = (t: number) => (t < 0.85 ? ease(t / 0.85) * 1.02 : 1.02 - 0.02 * Math.sin(((t - 0.85) / 0.15) * Math.PI / 2));

export interface CablePose { port: THREE.Vector3; dir: THREE.Vector3; far: THREE.Vector3 }

export class Cable {
  readonly group = new THREE.Group();
  private pts: THREE.Vector3[] = [];
  private prev: THREE.Vector3[] = [];
  private seg = 0.02;
  private tube: THREE.Mesh;
  private plug: THREE.Group;
  private led: THREE.MeshBasicMaterial;
  private t = 0;              // plug travel, 0 out .. 1 home
  private from = 0; private t0 = 0; private goal = false;
  private live = false;
  private homed = true;
  private drawn = false;
  /** Called when the plug reaches the port. */
  onHome?: () => void;

  constructor(private floor: (x: number, z: number) => number, color = '#151517') {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
    this.tube = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.plug = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(...PLUG), m);
    housing.position.z = PLUG[2] / 2;
    const metal = new THREE.Mesh(new THREE.BoxGeometry(PLUG[0] * 0.78, PLUG[1] * 0.55, 0.0065), new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: 1, roughness: 0.25 }));
    metal.position.z = -0.0032;
    // A tiny charge light on the plug, like many USB-C cables have.
    this.led = new THREE.MeshBasicMaterial({ color: '#000000' });
    const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.0016, 0.0016), this.led);
    dot.rotation.x = -Math.PI / 2; dot.position.set(0, PLUG[1] / 2 + 0.00005, PLUG[2] * 0.7);
    this.plug.add(housing, metal, dot);
    this.group.add(this.tube, this.plug);
    this.group.visible = false;
  }

  /** Plug in (true) or pull out (false); animates from wherever it is. */
  set(on: boolean, now: number) {
    if (on === this.goal) return;
    this.goal = on; this.from = this.t; this.t0 = now; this.homed = !on;
  }

  /** Where the plug's back end is for a given travel. */
  private ends(p: CablePose, t: number) {
    const out = (1 - t) * TRAVEL;
    const plugAt = p.port.clone().addScaledVector(p.dir, out);
    const back = p.port.clone().addScaledVector(p.dir, out + PLUG[2]);
    return { plugAt, back };
  }

  /** Advance the rope; true while anything still moves. */
  update(now: number, dt: number, pose: CablePose, charge: number): boolean {
    // Plug travel.
    const span = this.goal ? IN_MS : OUT_MS;
    const k = Math.min(1, (now - this.t0) / span);
    this.t = this.goal ? this.from + (1 - this.from) * click(k) : this.from * (1 - ease(k));
    // Once per plug-in, when the slide is over (the click's overshoot passes 1 before that).
    if (this.goal && !this.homed && k >= 1) { this.homed = true; this.onHome?.(); }
    const showing = this.goal || this.t > 0.001;
    if (!showing) { if (this.group.visible) { this.group.visible = false; this.live = false; } return false; }
    this.group.visible = true;
    const { plugAt, back } = this.ends(pose, Math.min(1, this.t));
    if (!this.live) { this.lay(back, pose.far); this.drawn = false; }

    // Verlet with fixed steps: gravity, damping, ground with friction.
    const steps = Math.max(1, Math.min(4, Math.round(dt / (1000 / 120))));
    const h = 1 / 120, g = -9.8 * h * h;
    let motion = 0;
    for (let s = 0; s < steps; s++) {
      for (let i = 1; i < N - 1; i++) {
        const p = this.pts[i], q = this.prev[i];
        const vx = (p.x - q.x) * 0.982, vy = (p.y - q.y) * 0.982, vz = (p.z - q.z) * 0.982;
        q.copy(p); p.x += vx; p.y += vy + g; p.z += vz;
      }
      this.pts[0].copy(back); this.pts[N - 1].copy(pose.far);
      for (let it = 0; it < 14; it++) {
        for (let i = 0; i < N - 1; i++) this.keep(i, i + 1, this.seg, 1);
        for (let i = 0; i < N - 2; i++) this.keep(i, i + 2, this.seg * 1.96, 0.12);   // bending stiffness
        // The first segments leave the plug straight, along the port's direction.
        this.pts[1].lerp(back.clone().addScaledVector(pose.dir, this.seg), 0.6);
        for (let i = 1; i < N - 1; i++) {
          const p = this.pts[i], fl = this.floor(p.x, p.z) + R;
          if (p.y < fl) { p.y = fl; const q = this.prev[i]; q.x += (p.x - q.x) * 0.35; q.z += (p.z - q.z) * 0.35; }
        }
      }
    }
    for (let i = 1; i < N - 1; i++) motion += this.pts[i].distanceToSquared(this.prev[i]);

    // Draw; the tube is rebuilt only while the rope moves.
    const travelling = this.goal ? this.t < 1 : this.t > 0.001;
    if (motion > 1e-12 || travelling || !this.drawn) {
      this.tube.geometry.dispose();
      this.tube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(this.pts, false, 'centripetal'), N * 3, R, 8, false);
      this.drawn = true;
    }
    this.plug.position.copy(plugAt);
    this.plug.lookAt(plugAt.clone().add(pose.dir));
    this.led.color.setRGB(0.15 * charge, 1.0 * charge, 0.3 * charge);
    return motion > 1e-12 || travelling || charge > 0;
  }

  /** Lay the rope out fresh: from the port, a short arc down, then along the desk to the far end, with slack. */
  private lay(a: THREE.Vector3, b: THREE.Vector3) {
    const len = a.distanceTo(b) * 1.1 + 0.03;
    this.seg = len / (N - 1);
    this.pts = []; this.prev = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), p = a.clone().lerp(b, t);
      p.y = Math.max(this.floor(p.x, p.z) + R, p.y + Math.sin(t * Math.PI) * 0.01);
      this.pts.push(p); this.prev.push(p.clone());
    }
    this.live = true;
  }

  private keep(i: number, j: number, rest: number, stiff: number) {
    const a = this.pts[i], b = this.pts[j];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    if (stiff < 1 && d > rest) return;              // bending only pushes apart, never pulls tight
    const f = ((d - rest) / d) * 0.5 * stiff;
    const pinA = i === 0, pinB = j === N - 1;
    if (!pinA) { a.x += dx * f * (pinB ? 2 : 1); a.y += dy * f * (pinB ? 2 : 1); a.z += dz * f * (pinB ? 2 : 1); }
    if (!pinB) { b.x -= dx * f * (pinA ? 2 : 1); b.y -= dy * f * (pinA ? 2 : 1); b.z -= dz * f * (pinA ? 2 : 1); }
  }

  /** Forget the rope's shape (the device changed): it is laid out again next frame. */
  reset() { this.live = false; this.drawn = false; }

  dispose() { this.tube.geometry.dispose(); }
}
