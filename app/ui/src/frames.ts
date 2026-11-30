import { invoke, listen } from './api';
type Cb = (f: number[]) => void;
const subs = new Set<Cb>();
let last: number[] | null = null;
const show = (f: number[]) => { last = f; subs.forEach(s => s(f)); };
listen<number[]>('frame', show).then(() => invoke<number[]>('frame')).then(f => { if (!last && f) show(f); }).catch(() => {});
/** Latest lighting frame, pushed outside React so 20 fps costs no re-render. */
export function onFrame(cb: Cb) {
  subs.add(cb);
  if (last) cb(last);
  return () => { subs.delete(cb); };
}
