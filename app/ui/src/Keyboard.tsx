import { memo, useEffect, useRef } from 'react';
import { describe, hex, keyName, type Action, type Key, type Rgb } from './api';
import { onFrame } from './frames';

// The drawing is 1384 x 428; its keys sit on a 54.8 px grid, with a few blocks shifted and some keys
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

/** Media symbols on a 16 x 16 square. */
const ICON: Record<string, string> = {
  bright: 'M8 5a3 3 0 1 1 0 6a3 3 0 1 1 0 -6zM7.2 0h1.6v3h-1.6zM7.2 13h1.6v3h-1.6zM0 7.2h3v1.6h-3zM13 7.2h3v1.6h-3z',
  prev: 'M2 2h2v12h-2zM14 2v12l-9 -6z', next: 'M12 2h2v12h-2zM2 2v12l9 -6z', play: 'M1 2v12l8 -6zM10 2h2v12h-2zM13 2h2v12h-2z',
  mute: 'M1 5h3l4 -4v14l-4 -4h-3zM10 5l1 -1l5 5l-1 1zM15 4l1 1l-5 5l-1 -1z',
};
const SHIFTED: Record<string, string> = { grave: '~', 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', minus: '_', equal: '+', lbrack: '{', rbrack: '}', bslash: '|', semi: ':', quote: '"', comma: '<', dot: '>', slash: '?' };

/** What is printed on the cap; its colour is the light of the key. */
function Legend({ of: k, part }: { of: Key; part: 'legend' | 'bloom' }) {
  const [x, y, w, h] = box(k), paint = { 'data-k': k.id, 'data-part': part, style: { opacity: 0 } };
  if (k.id === 'logo') return <circle cx={x + w / 2} cy={y + h / 2} r={16} fill="none" strokeWidth={9} {...paint} data-line="" />;
  if (ICON[k.id]) return <path d={ICON[k.id]} transform={`translate(${x + w / 2 - 8} ${y + h / 2 - 8})`} {...paint} />;
  if (k.id === 'space') return <rect x={x + w / 2 - 12} y={y + 12} width={24} height={3} rx={1.5} {...paint} />;
  const label = k.id === '5' ? '5' : k.label, word = label.length > 2 || k.group === 'mod' && label.length > 1;
  return <text x={x + w / 2} y={y + (word ? 17 : 20)} textAnchor="middle" fontSize={word ? 10.5 : k.group === 'fn' || k.group === 'g' ? 14 : 17} fontWeight={700} {...paint}>{word ? label.toUpperCase() : label}</text>;
}

/** Drawn from the layout: deck, light in the gaps, caps and lit legends. Colours are set straight on the shapes, 20 times a second. */
const Picture = memo(function Picture({ layout, bank, uid }: { layout: Key[]; bank: number; uid: string }) {
  const caps = layout.filter(k => k.group !== 'logo');
  return (
    <>
      <defs>
        <linearGradient id={uid + 'd'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--deck-edge)" /><stop offset=".04" stopColor="var(--deck)" /><stop offset="1" stopColor="var(--well)" /></linearGradient>
        <linearGradient id={uid + 'c'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#26262a" /><stop offset="1" stopColor="var(--cap)" /></linearGradient>
      </defs>
      <rect width={W} height={H} rx={14} fill={`url(#${uid}d)`} />
      <rect x={1146} y={22} width={190} height={30} rx={15} fill="var(--well)" stroke="#0008" />
      {Array.from({ length: 29 }, (_, i) => <path key={i} d={`M${1159 + i * 5.9} 25v24`} stroke="#8a8d90" strokeOpacity={0.45} strokeWidth={2} />)}
      <g style={{ filter: 'blur(6px)', mixBlendMode: 'screen' }} aria-hidden>{caps.map(k => <Shape key={k.id} of={k} grow={ROUND.has(k.group) ? 1 : 3} data-k={k.id} data-part="glow" style={{ opacity: 0 }} />)}</g>
      {caps.map(k => <Shape key={k.id} of={k} fill={`url(#${uid}c)`} stroke="#0a0a0b" strokeWidth={1.5} />)}
      {caps.map(k => SHIFTED[k.id] && <text key={k.id} x={box(k)[0] + box(k)[2] / 2} y={box(k)[1] + 38} textAnchor="middle" fontSize={12} fill="var(--cap-unlit)">{SHIFTED[k.id]}</text>)}
      {MX.map((x, b) => <g key={x}><circle cx={x} cy={38} r={18} fill={`url(#${uid}c)`} stroke="#0a0a0b" strokeWidth={1.5} /><text x={x} y={43} textAnchor="middle" fontSize={13} fontWeight={700} fill={b === bank ? '#fff34d' : 'var(--cap-unlit)'}>{b < 3 ? `M${b + 1}` : 'MR'}</text></g>)}
      <g aria-hidden>{layout.map(k => <Legend key={k.id} of={k} part="legend" />)}</g>
      <g style={{ filter: 'blur(2.5px)', mixBlendMode: 'screen' }} aria-hidden>{layout.map(k => <Legend key={k.id} of={k} part="bloom" />)}</g>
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
        if (e.dataset.line === '') e.style.stroke = col; else e.style.fill = col;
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
