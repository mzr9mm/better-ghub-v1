// Flat pictures of each supported model, swapped by what is connected (or what the user picked).
// The G915 is the live drawing (real key colours); the others are drawn from simple key rows.
import { memo, useState } from 'react';
import { Mouse as MouseIcon } from 'lucide-react';
import type { Action, Key, Profile } from './api';
import type { KbModel, MouseColor, MouseModel } from './devices';
import { Keyboard } from './Keyboard';
import { Mouse } from './Mouse';

type Cap = [number, number, number, number?]; // x, y, width, height (key units)

/** Rows of a full-size ANSI board, in key units. Returns caps for the main block, and optionally nav + numpad. */
function ansi(withSide: boolean, fRowFull = false): Cap[] {
  const caps: Cap[] = [];
  const row = (y: number, x0: number, ws: number[]) => { let x = x0; ws.forEach(w => { if (w < 0) x += -w; else { caps.push([x, y, w]); x += w; } }); };
  if (fRowFull) row(0, 0, Array(14).fill(15 / 14));
  else row(0, 0, [1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1]);
  const y = (r: number) => 1.25 + r;
  row(y(0), 0, [...Array(13).fill(1), 2]);
  row(y(1), 0, [1.5, ...Array(12).fill(1), 1.5]);
  row(y(2), 0, [1.75, ...Array(11).fill(1), 2.25]);
  row(y(3), 0, [2.25, ...Array(10).fill(1), 2.75]);
  row(y(4), 0, [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]);
  if (withSide) {
    row(0, 15.25, [1, 1, 1]);
    row(y(0), 15.25, [1, 1, 1]); row(y(1), 15.25, [1, 1, 1]);
    row(y(3), 16.25, [1]); row(y(4), 15.25, [1, 1, 1]);
    row(y(0), 18.5, [1, 1, 1, 1]); row(y(1), 18.5, [1, 1, 1]); row(y(2), 18.5, [1, 1, 1]); row(y(3), 18.5, [1, 1, 1]); row(y(4), 18.5, [2, 1]);
    caps.push([21.5, y(1), 1, 2], [21.5, y(3), 1, 2]);
  }
  return caps;
}

const STYLE: Record<Exclude<KbModel, 'g915'>, { caps: Cap[]; deck: string; cap: string; edge: string; r: number; pad: number; rest?: boolean; legend?: string }> = {
  mxkeys: { caps: ansi(true), deck: '#2b2c2f', cap: '#1b1c1e', edge: '#3a3b3f', r: 0.32, pad: 0.45, legend: '#8b8d92' },
  mxmini: { caps: ansi(false, true), deck: '#2b2c2f', cap: '#1b1c1e', edge: '#3a3b3f', r: 0.32, pad: 0.45, legend: '#8b8d92' },
  deathstalker: { caps: ansi(true), deck: '#202022', cap: '#2c2c2f', edge: '#3a3a3d', r: 0.12, pad: 0.55, rest: true, legend: '#5fd36a' },
};

/** A keyboard drawn from rows of caps: deck, caps, and a soft light line for the low-profile ones. */
const FlatKeyboard = memo(function FlatKeyboard({ model }: { model: Exclude<KbModel, 'g915'> }) {
  const s = STYLE[model], U = 40, gap = 0.1;
  const w = Math.max(...s.caps.map(c => c[0] + c[2])), h = Math.max(...s.caps.map(c => c[1] + (c[3] ?? 1)));
  const W = (w + s.pad * 2) * U, Hk = (h + s.pad * 2) * U, rest = s.rest ? 2.6 * U : 0;
  return (
    <svg className="flatkb" viewBox={`0 0 ${W} ${Hk + rest}`} role="img" aria-label={model}>
      <defs><linearGradient id={'fk' + model} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.edge} /><stop offset=".06" stopColor={s.deck} /><stop offset="1" stopColor={s.deck} /></linearGradient></defs>
      <rect width={W} height={Hk} rx={s.r * U * 1.4} fill={`url(#fk${model})`} />
      {s.caps.map(([x, y, cw, ch = 1], i) => (
        <rect key={i} x={(x + s.pad + gap / 2) * U} y={(y + s.pad + gap / 2) * U} width={(cw - gap) * U} height={(ch - gap) * U} rx={s.r * U} fill={s.cap} stroke="#00000080" strokeWidth={1} />
      ))}
      {s.legend && s.caps.map(([x, y, cw], i) => cw <= 1.05 && <circle key={'l' + i} cx={(x + s.pad + cw / 2) * U} cy={(y + s.pad + 0.5) * U} r={1.6} fill={s.legend} opacity={0.55} />)}
      {s.rest && <rect x={U * 0.6} y={Hk + 0.35 * U} width={W - U * 1.2} height={rest - 0.5 * U} rx={U * 0.6} fill="#1a1a1c" stroke="#2e2e31" />}
    </svg>
  );
});

/** The G604 as a studio render (3d/work-new/32_card_g604.py). The picture comes from a third-party model, so it is
 *  kept out of the public repo; without it the card shows a plain icon. */
function G604() {
  const [ok, setOk] = useState(true);
  return ok ? <img className="flatmouse" src="art/g604.webp" alt="G604" draggable={false} onError={() => setOk(false)} /> : <MouseIcon className="flatmouse none" aria-label="G604" strokeWidth={1} />;
}

export function KbArt({ model, layout, bank, pressed }: { model: KbModel; layout: Key[]; bank: number; pressed: string[] }) {
  return model === 'g915' ? <Keyboard layout={layout} bank={bank} pressed={pressed} live /> : <FlatKeyboard model={model} />;
}

export function MouseArt({ model, finish, buttons, profiles, pressed }: { model: MouseModel; finish: MouseColor; buttons: Record<string, Action>; profiles: Profile[]; pressed: string[] }) {
  if (model === 'g604') return <G604 />;
  return <div className="mouseart" data-finish={finish}><Mouse buttons={buttons} thumb="" pressed={pressed} profiles={profiles} /></div>;
}
