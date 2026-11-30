import { useEffect, useRef } from 'react';
import { describe, hex, keyName, type Action, type Key, type Rgb } from './api';
import { onFrame } from './frames';

const U = 40, GAP = 2.6, PX = 26, PY = 34;
const W = 24 * U + PX * 2, H = 7.35 * U + PY * 2 - 6;
const X = (v: number) => PX + v * U, Y = (v: number) => PY + v * U;

/** ISO Enter: full 1.5u on top, 1.25u below, so it steps around the `\` key. */
function shape(k: Key, g: number): string {
  const x = X(k.x) + g, y = Y(k.y) + g, w = k.w * U - g * 2, h = k.h * U - g * 2, r = 5;
  if (k.id !== 'enter') return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  const step = 0.25 * U, top = U - g * 2;
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - step - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - top - r)}h${-(step - r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(top - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}

function Media({ id, x, y }: { id: string; x: number; y: number }) {
  const d: Record<string, string> = {
    prev: 'M-5 -4v8M5 -4l-7 4l7 4z', next: 'M5 -4v8M-5 -4l7 4l-7 4z', play: 'M-6 -4l6 4l-6 4zM3 -4v8M6 -4v8', mute: 'M-6 -2h2l4 -3v10l-4 -3h-2zM3 -2l4 4M7 -2l-4 4',
    bright: 'M-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0M0 -6v1.6M0 6v-1.6M-6 0h1.6M6 0h-1.6M-4.2 -4.2l1.1 1.1M4.2 4.2l-1.1 -1.1M-4.2 4.2l1.1 -1.1M4.2 -4.2l-1.1 1.1',
  };
  return <path d={d[id]} transform={`translate(${x} ${y})`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />;
}

interface Props {
  layout: Key[]; bank: number; pressed: string[];
  colors?: Record<string, Rgb>;
  /** Shows live engine frames when no fixed colours are given. */
  live?: boolean;
  selected?: string[]; marks?: Record<string, Action>; filter?: (k: Key) => boolean;
  onKey?: (k: Key, drag: boolean) => void; onBank?: (b: number) => void;
}

export function Keyboard({ layout, bank, pressed, colors, live, selected = [], marks, filter, onKey, onBank }: Props) {
  const root = useRef<SVGSVGElement>(null);
  const drag = useRef(false);
  const paint = useRef<(at: (i: number) => Rgb) => void>(() => {});
  paint.current = at => {
    const el = root.current;
    if (!el) return;
    layout.forEach((k, i) => {
      const c = at(i), sum = Math.max(...c);
      const n = el.querySelectorAll<SVGElement>(`[data-k="${k.id}"]`);
      // Legends stay readable on unlit keys; the glow carries the true colour.
      const boost = sum > 0 ? Math.max(1, 150 / sum) : 0;
      n.forEach(e => {
        if (e.dataset.part === 'glow') { e.style.fill = hex(c); e.style.opacity = String(Math.min(0.85, sum / 220)); }
        else e.style.color = sum < 14 ? 'var(--cap-unlit)' : hex(c.map(v => Math.min(255, Math.round(v * boost))) as Rgb);
      });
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
      <rect x={1} y={1} width={W - 2} height={H - 2} rx={12} className="deck" />
      <rect x={X(19.7)} y={8} width={U * 4.1} height={Y(0.75) - 8} rx={7} className="well" />
      <rect x={X(20.2)} y={14} width={U * 3.1} height={Y(0.75) - 22} rx={4} className="roller" />
      {Array.from({ length: 30 }, (_, i) => <line key={i} x1={X(20.28) + i * 4.1} x2={X(20.28) + i * 4.1} y1={16} y2={Y(0.75) - 10} className="knurl" />)}
      <g className="glow" style={{ filter: 'blur(7px)' }} aria-hidden>
        {layout.map(k => k.group === 'media' || k.group === 'logo'
          ? <circle key={k.id} data-k={k.id} data-part="glow" cx={X(k.x + k.w / 2)} cy={Y(k.y + k.h / 2)} r={k.group === 'logo' ? 13 : 10} style={{ opacity: 0 }} />
          : <rect key={k.id} data-k={k.id} data-part="glow" x={X(k.x) - 1} y={Y(k.y) - 1} width={k.w * U + 2} height={k.h * U + 2} rx={6} style={{ opacity: 0 }} />)}
      </g>
      {[0, 1, 2].map(b => (
        <g key={b} className={'mkey' + (b === bank ? ' on' : '')} role={onBank ? 'button' : undefined} tabIndex={onBank ? 0 : undefined} aria-label={`Bank M${b + 1}`} aria-pressed={b === bank}
          onClick={() => onBank?.(b)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onBank?.(b); } }}>
          <circle cx={X(3.3 + b * 1.0)} cy={Y(0.15)} r={13} />
          <text x={X(3.3 + b * 1.0)} y={Y(0.15) + 3.6}>M{b + 1}</text>
        </g>
      ))}
      <g className="mkey still"><circle cx={X(6.3)} cy={Y(0.15)} r={13} /><text x={X(6.3)} y={Y(0.15) + 3.6}>MR</text></g>
      {layout.map(k => {
        const on = selected.includes(k.id), can = usable(k), mark = marks?.[k.id];
        const set = mark && mark.type !== 'default';
        const round = k.group === 'media' || k.group === 'logo';
        const cx = X(k.x + k.w / 2), cy = Y(k.y + k.h / 2);
        return (
          <g key={k.id} className={'key' + (on ? ' sel' : '') + (can ? ' can' : '') + (set ? ' set' : '') + (onKey && !can ? ' dimmed' : '') + (pressed.includes(k.id) ? ' down' : '')}
            role={can ? 'button' : undefined} tabIndex={can && k.group === 'g' ? 0 : undefined} aria-label={can ? keyName(k.id) : undefined} aria-pressed={can ? on : undefined}
            onPointerDown={e => { if (can && e.button === 0) { (e.target as Element).releasePointerCapture?.(e.pointerId); drag.current = true; onKey!(k, false); } }}
            onPointerEnter={() => { if (can && drag.current) onKey!(k, true); }}
            onKeyDown={e => { if (can && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onKey!(k, false); } }}>
            {can && <title>{set ? `${keyName(k.id)}: ${describe(mark)}` : keyName(k.id)}</title>}
            {round ? <circle className="cap" cx={cx} cy={cy} r={k.group === 'logo' ? 17 : 13} /> : <><path className="cap" d={shape(k, GAP)} /><path className="top" d={shape(k, GAP + 2.6)} /></>}
            <g data-k={k.id} data-part="text" className="legend">
              {round ? (k.group === 'logo' ? <path d={`M${cx + 5} ${cy - 8}a9 9 0 1 0 0 16v-7h-6`} fill="none" stroke="currentColor" strokeWidth={3.4} /> : <Media id={k.id} x={cx} y={cy} />)
                : k.id === 'space' ? <rect x={cx - 11} y={cy - 4} width={22} height={2.6} rx={1.3} fill="currentColor" />
                  : k.id === 'enter' ? <path d={`M${cx + 14} ${cy - 5}v6h-14m4 -4l-4 4l4 4`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                    : <text x={cx} y={Y(k.y) + (k.h > 1 ? k.h * U / 2 + 4 : 19)} className={k.label.length > 2 ? 'small' : ''}>{k.label}</text>}
            </g>
            {set && !round && <circle className="dot" cx={X(k.x + k.w) - 9} cy={Y(k.y + k.h) - 9} r={2.6} />}
          </g>
        );
      })}
    </svg>
  );
}
