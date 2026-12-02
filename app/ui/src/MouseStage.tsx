// Where things are on the 3D MX Master 3 and where the camera goes for each of them.
// Model space (metres): x towards the thumb side, y up, z towards the front, origin under the
// middle. Points were picked on the model (open the app with ?pick and click: it logs them).
import type { View } from './Mouse3D';

type V3 = [number, number, number];

export const ANCHORS: Record<string, V3> = {
  middle: [-0.0072, 0.046, 0.03],
  shift: [-0.0084, 0.043, 0.0118],
  thumb: [0.0194, 0.0403, -0.0044],
  forward: [0.0205, 0.025, 0.0019],
  back: [0.0204, 0.0296, -0.0104],
  gesture: [0.024, 0.012, 0.0],
  wheel: [-0.0072, 0.046, 0.03],
  pointer: [-0.008, 0.045, -0.03],
  led: [0.0161, 0.0411, -0.0145],
};

/** Whole mouse at 45 degrees from behind the thumb side, like Options+. */
export const OVERVIEW: View = { target: [0.004, 0.02, 0.004], az: 150, el: 50, dist: 0.4 };
/** Point and scroll: more from above, the wheels and the palm visible. */
export const TOPVIEW: View = { target: [0.002, 0.02, 0.006], az: 165, el: 64, dist: 0.38 };

/** Close-up of one part: the camera faces it from the side it is seen best. */
const CLOSE: Record<string, { az: number; el: number; dist: number }> = {
  middle: { az: 160, el: 48, dist: 0.17 },
  wheel: { az: 160, el: 48, dist: 0.18 },
  shift: { az: 170, el: 60, dist: 0.16 },
  thumb: { az: 112, el: 30, dist: 0.16 },
  forward: { az: 100, el: 20, dist: 0.15 },
  back: { az: 100, el: 20, dist: 0.15 },
  gesture: { az: 92, el: 16, dist: 0.16 },
  pointer: { az: 170, el: 68, dist: 0.22 },
};

export function closeView(id: string): View {
  const c = CLOSE[id] ?? { az: OVERVIEW.az, el: OVERVIEW.el, dist: 0.16 };
  const a = ANCHORS[id] ?? OVERVIEW.target;
  // Aim slightly between the part and the middle of the mouse, so it stays in context.
  const t: V3 = [a[0] * 0.8 + OVERVIEW.target[0] * 0.2, a[1] * 0.8 + OVERVIEW.target[1] * 0.2, a[2] * 0.8 + OVERVIEW.target[2] * 0.2];
  return { target: t, ...c };
}
