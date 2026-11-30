import { describe, type Action, type Profile } from './api';

export const PARTS: Record<string, { name: string; hint: string }> = {
  middle: { name: 'Wheel click', hint: 'Pressing the main wheel' },
  shift: { name: 'Mode button', hint: 'Behind the main wheel' },
  thumb: { name: 'Thumb wheel', hint: 'The steel wheel on the side' },
  forward: { name: 'Forward', hint: 'Upper button under the thumb wheel' },
  back: { name: 'Back', hint: 'Lower button under the thumb wheel' },
  gesture: { name: 'Gesture button', hint: 'Under the thumb rest' },
};
// Callout anchor on the mouse, then label position.
const SPOTS: Record<string, [number, number, number, number, 'start' | 'end']> = {
  middle: [251, 92, 420, 60, 'start'], shift: [251, 158, 420, 148, 'start'], thumb: [118, 214, -10, 150, 'end'],
  forward: [112, 262, -10, 232, 'end'], back: [108, 296, -10, 314, 'end'], gesture: [66, 336, -10, 396, 'end'],
};

export function Mouse({ buttons, thumb, selected, pressed, profiles, onPick }: { buttons: Record<string, Action>; thumb: string; selected?: string; pressed: string[]; profiles: Profile[]; onPick?: (id: string) => void }) {
  const cls = (id: string) => 'part' + (selected === id ? ' sel' : '') + (pressed.includes(id) ? ' down' : '') + (onPick ? ' can' : '');
  const on = (id: string) => ({ onClick: () => onPick?.(id) });
  return (
    <svg className="mouse" viewBox={onPick ? '-190 0 800 520' : '30 10 330 500'} role="group" aria-label="MX Master 3">
      <path className="m-rest" d="M108 190C70 214 38 270 34 330C31 378 52 414 92 420C130 425 140 380 138 330L132 220Z" />
      <path className="m-body" d="M150 40C196 14 284 12 320 44C350 74 356 150 354 230C352 330 338 424 292 468C262 496 206 498 172 474C128 442 112 372 110 300C108 200 118 72 150 40Z" />
      <path className="m-seam" d="M232 26C230 70 230 180 226 246M272 26C274 70 276 180 278 246M112 252C170 238 316 236 354 250" />
      <path className="m-sheen" d="M160 270C164 360 186 440 232 466" />
      <g className={cls('middle')} {...on('middle')}>
        <rect x={236} y={56} width={32} height={76} rx={15} />
        {Array.from({ length: 10 }, (_, i) => <line key={i} x1={240} x2={264} y1={66 + i * 6.4} y2={66 + i * 6.4} />)}
      </g>
      <g className={cls('shift')} {...on('shift')}><rect x={238} y={146} width={28} height={22} rx={7} /></g>
      <g className={cls('thumb')} {...on('thumb')}>
        <rect x={102} y={182} width={30} height={60} rx={11} transform="rotate(6 117 212)" />
        {Array.from({ length: 9 }, (_, i) => <line key={i} x1={106} x2={128} y1={190 + i * 5.6} y2={190 + i * 5.6} transform="rotate(6 117 212)" />)}
      </g>
      <g className={cls('forward')} {...on('forward')}><path d="M100 254L130 250Q136 262 134 272L98 277Q93 264 100 254Z" /></g>
      <g className={cls('back')} {...on('back')}><path d="M96 284L134 279Q138 296 132 306L92 310Q89 296 96 284Z" /></g>
      <g className={cls('gesture')} {...on('gesture')}><ellipse cx={72} cy={342} rx={23} ry={34} transform="rotate(10 72 342)" /></g>
      {onPick && Object.entries(SPOTS).map(([id, [ax, ay, lx, ly, anchor]]) => (
        <g key={id} className={'callout' + (selected === id ? ' sel' : '')} role="button" tabIndex={0} aria-pressed={selected === id} onClick={() => onPick(id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id); } }}>
          <path d={`M${ax} ${ay}L${lx + (anchor === 'end' ? 8 : -8)} ${ly - 4}`} />
          <circle cx={ax} cy={ay} r={3.5} />
          <rect className="hit" x={anchor === 'end' ? lx - 178 : lx - 6} y={ly - 24} width={186} height={44} rx={8} />
          <text x={lx} y={ly - 5} textAnchor={anchor} className="c-name">{PARTS[id].name}</text>
          <text x={lx} y={ly + 12} textAnchor={anchor} className="c-val">{id === 'thumb' ? thumb : describe(buttons[id], profiles)}</text>
        </g>
      ))}
    </svg>
  );
}
