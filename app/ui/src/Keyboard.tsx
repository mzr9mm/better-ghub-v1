import { memo, useEffect, useRef } from 'react';
import { describe, hex, keyName, type Action, type Key, type Rgb } from './api';
import { onFrame } from './frames';
import base from './assets/base.webp';
import legend from './assets/legend.png';

// The picture is 1384 x 428; its keys sit on a 54.8 px grid, with a few blocks shifted and some keys
// that follow no grid. [left, top, width, height] of the cap.
const W = 1384, H = 428, U = 54.8;
type Box = [number, number, number, number];
const ODD: Record<string, Box> = {
  logo: [36, 13, 54, 54], bright: [619, 18, 40, 40], prev: [1141, 84, 42, 42], play: [1193, 84, 42, 42], next: [1245, 84, 42, 42], mute: [1297, 84, 42, 42],
  lctrl: [109, 370, 75, 47], lwin: [194, 370, 58, 47], lalt: [263, 370, 58, 47], space: [326, 370, 311, 47], ralt: [645, 370, 58, 47], rwin: [713, 370, 58, 47], menu: [782, 370, 58, 47], rctrl: [850, 370, 75, 47],
  enter: [851, 206, 74, 102],
};
function box(k: Key): Box {
  if (ODD[k.id]) return ODD[k.id];
  const dx = k.group === 'g' ? 9 : k.group === 'nav' || k.group === 'arrow' ? 6 : k.group === 'pad' ? 14.5 : 0;
  const x = 186.5 + U * (k.x - 2.4) - 27.4 + dx, y = 173 + 55 * (k.y - 2.2) - 27.5 + (k.y === 1 ? -2.5 : 0);
  return [x + 3.4, y + 4, k.w * U - 6.8, k.h * 55 - 8];
}
/** The tall Enter is wider on top, so it steps around the key beside it. */
const ENTER = 'M851 212a6 6 0 0 1 6 -6h62a6 6 0 0 1 6 6v90a6 6 0 0 1 -6 6h-48a6 6 0 0 1 -6 -6v-42h-8a6 6 0 0 1 -6 -6z';
const ROUND = new Set(['logo', 'media']);
function Shape({ of: k, grow = 0, ...rest }: { of: Key; grow?: number } & React.SVGProps<SVGPathElement>) {
  if (k.id === 'enter') return <path d={ENTER} {...rest} />;
  const [x, y, w, h] = box(k), r = ROUND.has(k.group) ? w / 2 : 6, a = x - grow, b = y - grow, c = w + grow * 2, d = h + grow * 2, q = r + grow;
  return <path d={`M${a + q} ${b}h${c - 2 * q}a${q} ${q} 0 0 1 ${q} ${q}v${d - 2 * q}a${q} ${q} 0 0 1 ${-q} ${q}h${-(c - 2 * q)}a${q} ${q} 0 0 1 ${-q} ${-q}v${-(d - 2 * q)}a${q} ${q} 0 0 1 ${q} ${-q}z`} {...rest} />;
}
const MX = [228, 280, 332, 383];

/** Picture, light in the gaps and lit legends. Colours are set straight on the shapes, 20 times a second. */
const Picture = memo(function Picture({ layout, bank, uid }: { layout: Key[]; bank: number; uid: string }) {
  return (
    <>
      <defs>
        <mask id={uid + 'l'} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H} style={{ maskType: 'luminance' }}><image href={legend} width={W} height={H} /></mask>
        {/* Light comes out around the caps, not through them. */}
        <mask id={uid + 'g'} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><rect width={W} height={H} fill="#fff" />{layout.map(k => k.group !== 'logo' && <Shape key={k.id} of={k} grow={-1} fill="#0b0b0b" />)}</mask>
      </defs>
      <image href={base} width={W} height={H} />
      <g mask={`url(#${uid}g)`} style={{ mixBlendMode: 'screen' }} aria-hidden>
        <g style={{ filter: 'blur(6px)' }}>{layout.map(k => k.group !== 'logo' && <Shape key={k.id} of={k} grow={ROUND.has(k.group) ? 1 : 3} data-k={k.id} data-part="glow" style={{ opacity: 0 }} />)}</g>
      </g>
      <g mask={`url(#${uid}l)`} aria-hidden>
        {layout.map(k => <Shape key={k.id} of={k} data-k={k.id} data-part="legend" fill="#000" style={{ opacity: 0 }} />)}
        {MX.map((x, b) => <circle key={x} cx={x} cy={38} r={18} fill={b === bank ? '#fff34d' : '#77777d'} />)}
      </g>
      <g mask={`url(#${uid}l)`} style={{ filter: 'blur(2.5px)', mixBlendMode: 'screen' }} aria-hidden>{layout.map(k => <Shape key={k.id} of={k} data-k={k.id} data-part="bloom" style={{ opacity: 0 }} />)}</g>
    </>
  );
});

interface Props {
  layout: Key[]; bank: number; pressed: string[];
  colors?: Record<string, Rgb>;
  /** Shows live engine frames when no fixed colours are given. */
  live?: boolean;
  selected?: string[]; marks?: Record<string, Action>; filter?: (k: Key) => boolean;
  onKey?: (k: Key, drag: boolean) => void; onBank?: (b: number) => void;
}

let serial = 0;
export function Keyboard({ layout, bank, pressed, colors, live, selected = [], marks, filter, onKey, onBank }: Props) {
  const root = useRef<SVGSVGElement>(null);
  const uid = useRef(`kb${++serial}`).current;
  const drag = useRef(false);
  const parts = useRef<SVGElement[][] | null>(null);
  const paint = useRef<(at: (i: number) => Rgb) => void>(() => {});
  paint.current = at => {
    const el = root.current;
    if (!el) return;
    parts.current ??= layout.map(k => [...el.querySelectorAll<SVGElement>(`[data-k="${k.id}"]`)]);
    layout.forEach((k, i) => {
      const c = at(i), top = Math.max(...c);
      // LEDs look brighter than their numbers; the hue stays true.
      const lift = top > 0 ? Math.pow(top / 255, 0.55) * 255 / top : 0;
      const col = hex(c.map(v => Math.min(255, Math.round(v * lift))) as Rgb);
      for (const e of parts.current![i]) {
        e.style.fill = col;
        e.style.opacity = top < 6 ? '0' : e.dataset.part === 'glow' ? '0.8' : e.dataset.part === 'bloom' ? '0.55' : '1';
      }
    });
  };
  useEffect(() => { if (colors) paint.current(i => colors[layout[i].id] ?? [0, 0, 0]); }, [colors, layout]);
  useEffect(() => (live && !colors ? onFrame(f => paint.current(i => [f[i * 3] ?? 0, f[i * 3 + 1] ?? 0, f[i * 3 + 2] ?? 0])) : undefined), [live, colors, layout]);
  useEffect(() => {
    const up = () => { drag.current = false; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const usable = (k: Key) => !!onKey && (!filter || filter(k));
  return (
    <svg ref={root} className="kb" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="G915 keyboard">
      <Picture layout={layout} bank={bank} uid={uid} />
      {onBank && [0, 1, 2].map(b => (
        <circle key={b} className="mhit" cx={MX[b]} cy={38} r={20} role="button" tabIndex={0} aria-label={`Bank M${b + 1}`} aria-pressed={b === bank}
          onClick={() => onBank(b)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onBank(b); } }} />
      ))}
      {layout.map(k => {
        const on = selected.includes(k.id), can = usable(k), mark = marks?.[k.id], [x, y, w, h] = box(k);
        const set = mark && mark.type !== 'default';
        return (
          <g key={k.id} className={'key' + (on ? ' sel' : '') + (can ? ' can' : '') + (onKey && !can && !ROUND.has(k.group) ? ' dimmed' : '') + (pressed.includes(k.id) ? ' down' : '')}
            role={can ? 'button' : undefined} tabIndex={can && k.group === 'g' ? 0 : undefined} aria-label={can ? keyName(k.id) : undefined} aria-pressed={can ? on : undefined}
            onPointerDown={e => { if (can && e.button === 0) { (e.target as Element).releasePointerCapture?.(e.pointerId); drag.current = true; onKey!(k, false); } }}
            onPointerEnter={() => { if (can && drag.current) onKey!(k, true); }}
            onKeyDown={e => { if (can && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onKey!(k, false); } }}>
            {can && <title>{set ? `${keyName(k.id)}: ${describe(mark)}` : keyName(k.id)}</title>}
            <Shape of={k} className="khit" />
            {set && <circle className="dot" cx={x + w - 10} cy={y + h - 9} r={3.6} />}
          </g>
        );
      })}
    </svg>
  );
}
