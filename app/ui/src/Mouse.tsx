import { ArrowLeftCircle, ArrowRightCircle, ChevronRight, Disc3, Gauge, Move, MousePointerClick, ToggleLeft, type LucideIcon } from 'lucide-react';
import { describe, type Action, type Profile } from './api';

export const PARTS: Record<string, { name: string; hint: string }> = {
  middle: { name: 'Wheel click', hint: 'Pressing the main wheel' },
  shift: { name: 'Mode button', hint: 'Behind the main wheel' },
  thumb: { name: 'Thumb wheel', hint: 'The steel wheel on the side' },
  forward: { name: 'Forward', hint: 'Front button under the thumb wheel' },
  back: { name: 'Back', hint: 'Rear button under the thumb wheel' },
  gesture: { name: 'Gesture button', hint: 'Hidden in the thumb rest' },
};

type Cls = (id: string) => string;
type On = (id: string) => { onClick: () => void };

/** From above. Drawn by hand from product photos, in their pixel space (390..905 by 90..852). */
function Top({ cls, on }: { cls: Cls; on: On }) {
  return (
    <>
      <path className="m-base" d="M391 648C391 676 408 700 440 725C530 786 600 851 702 851C802 850 874 794 892 700C906 630 900 540 889 462L700 470L540 560Z" />
      {/* thumb rest */}
      <path className="m-wing" d="M541 318L520 330C513 347 507 368 479 381C448 394 421 404 416 444C405 520 388 590 391 652C470 712 560 792 705 829C640 790 575 690 544 606Z" />
      <g className="m-groove">
        <path d="M437 462C432 540 432 610 452 692" /><path d="M462 440C460 540 470 640 520 738" /><path d="M487 420C486 540 510 660 594 780" /><path d="M508 520C520 630 560 720 660 812" /><path d="M530 600C560 690 610 760 740 820" />
      </g>
      {/* shell */}
      <path className="m-shell" d="M543 392C541 300 541 230 547 160C548 118 566 92 607 93C690 97 786 119 850 155C868 166 875 205 879 245C885 330 881 398 888 460C899 540 905 618 894 690C880 780 804 829 705 829C640 790 575 690 544 606Z" />
      <path className="m-glow" d="M880 470C886 540 880 620 842 700C880 660 892 600 889 520Z" />
      <path className="m-fold" d="M545 606C565 660 600 700 650 728" />
      <path className="m-edge" d="M607 94C690 98 786 120 850 156C868 167 875 205 879 245" />
      {/* buttons */}
      <path className="m-seam" d="M543 393L655 369Q664 367 664 357V181Q664 170 675 170H736Q747 170 747 181V369Q747 379 756 382L849 413Q860 416 860 404C862 320 856 220 851 157M705 170V106" />
      <path className="m-bridge" d="M666 183Q666 172 677 172H734Q745 172 745 183V372L722 420H688L666 360Z" />
      <rect className="m-hole" x={679} y={189} width={51} height={117} rx={9} />
      <g className={cls('middle')} {...on('middle')}>
        <rect className="steel" x={683} y={195} width={19} height={105} rx={5} /><rect className="steel" x={708} y={195} width={19} height={105} rx={5} /><rect className="steel mid" x={701} y={195} width={8} height={105} />
        {Array.from({ length: 17 }, (_, i) => <path key={i} className="tooth" d={`M684 ${201 + i * 5.8}h17M709 ${201 + i * 5.8}h17`} />)}
        <rect className="hit" x={676} y={186} width={58} height={122} rx={9} />
      </g>
      <g className={cls('shift')} {...on('shift')}><rect className="btn3d" x={688} y={363} width={34} height={54} rx={8} /><rect className="face" x={693} y={366} width={24} height={43} rx={6} /><rect className="hit" x={680} y={355} width={50} height={70} rx={9} /></g>
      {/* thumb side */}
      <path className="m-pod" d="M524 336C520 380 514 400 516 440C514 500 522 560 530 584C535 598 546 594 546 578V520L541 400V322Z" />
      <path className="m-slot" d="M514 410q-5 26 0 56M515 488q-5 26 2 56" />
      <g className={cls('thumb')} {...on('thumb')}>
        <rect className="steel" x={517} y={405} width={27} height={106} rx={7} /><rect className="steel mid" x={516} y={448} width={29} height={13} rx={4} />
        {Array.from({ length: 6 }, (_, i) => <path key={i} className="tooth v" d={`M${521 + i * 3.8} 410v36M${521 + i * 3.8} 463v40`} />)}
        <rect className="hit" x={506} y={398} width={48} height={120} rx={10} />
      </g>
      <g className={cls('gesture')} {...on('gesture')}><rect className="btn3d" x={425} y={521} width={11} height={38} rx={5.5} transform="rotate(6 430 540)" /><circle className="hit" cx={436} cy={540} r={36} /></g>
    </>
  );
}

/** From the thumb side, in the pixel space of a side photo (290..708 by 236..426). */
function Side({ cls, on }: { cls: Cls; on: On }) {
  return (
    <>
      <circle className="steel" cx={379} cy={313} r={28} /><circle className="m-hole" cx={379} cy={313} r={20} />
      <path className="m-shell" d="M291 362Q291 356 298 351C332 327 366 304 402 285L455 262C498 241 540 234 582 240C622 248 652 274 682 307C698 325 706 337 708 345C706 366 688 386 662 397C643 407 636 418 622 422C580 427 520 426 478 422C468 418 460 411 452 403C420 407 370 405 340 400C322 394 304 380 291 362Z" />
      <path className="m-under" d="M297 366L392 331C416 324 430 330 431 350C433 372 440 388 452 403C420 407 370 405 340 400C322 394 308 382 297 366Z" />
      <path className="m-wing" d="M431 352C436 332 462 330 500 326C560 318 590 300 628 264C652 280 670 296 682 307C698 325 704 334 706 341C690 372 660 388 622 402C580 412 520 414 470 412C448 396 434 376 431 352Z" />
      <g className="m-groove"><path d="M436 366C500 372 590 352 668 296" /><path d="M444 384C520 394 610 370 686 314" /><path d="M456 398C540 410 630 384 700 332" /></g>
      <path className="m-base" d="M462 408C520 415 580 413 624 402C664 386 692 366 706 340L708 345C706 366 688 386 662 397C643 407 636 418 622 422C580 427 520 426 478 422Q468 418 462 408Z" />
      <path className="m-edge" d="M298 351C332 327 366 304 402 285L455 262C498 241 540 234 582 240C622 248 652 274 682 307" />
      <path className="m-seam" d="M402 285C420 280 438 272 455 262M455 262C466 276 468 296 456 318" />
      <rect className="m-pod" x={455} y={255} width={124} height={52} rx={26} transform="rotate(-15 517 281)" />
      <g className={cls('thumb')} {...on('thumb')} transform="rotate(-10 501 284)">
        <rect className="steel" x={471} y={264} width={28} height={40} rx={5} /><rect className="steel" x={503} y={264} width={28} height={40} rx={5} /><rect className="steel mid" x={498} y={263} width={6} height={42} />
        {Array.from({ length: 8 }, (_, i) => <path key={i} className="tooth v" d={`M${474 + i * 3.2} 266v36M${506 + i * 3.2} 266v36`} />)}
        <rect className="hit" x={464} y={258} width={74} height={52} rx={9} />
      </g>
      <rect className="m-led" x={542} y={267} width={13} height={3.4} rx={1.7} transform="rotate(-12 548 268)" />
      <g className={cls('forward')} {...on('forward')} transform="rotate(-13 490 324)"><rect className="btn3d" x={467} y={316} width={46} height={15} rx={7.5} /><rect className="hit" x={464} y={312} width={52} height={23} rx={9} /></g>
      <g className={cls('back')} {...on('back')} transform="rotate(-15 535 306)"><rect className="btn3d" x={512} y={298} width={47} height={15} rx={7.5} /><rect className="hit" x={509} y={294} width={53} height={23} rx={9} /></g>
      <g className={cls('gesture')} {...on('gesture')}><rect className="btn3d" x={518} y={384} width={42} height={9} rx={4.5} transform="rotate(-6 539 388)" /><rect className="hit" x={506} y={372} width={66} height={32} rx={12} /></g>
    </>
  );
}

const TOP = 'translate(60 -38) scale(.5)', SIDE = 'translate(40 246) scale(.78)';
// Point on the drawing, side of the callout box, its middle.
const BOX_W = 218, LEFT = -62, RIGHT = 606;
const SPOTS: Record<string, [number, number, 'l' | 'r', number, LucideIcon]> = {
  middle: [424, 86, 'r', 70, MousePointerClick], shift: [422, 157, 'r', 168, ToggleLeft], thumb: [322, 190, 'l', 110, Disc3], gesture: [276, 232, 'l', 236, Move],
  forward: [412, 503, 'l', 532, ArrowRightCircle], back: [468, 481, 'r', 430, ArrowLeftCircle],
  // Point and scroll: the main wheel, the sensor under the palm.
  // Wheel box on the left, wired to the wheel on the top view; thumb wheel box at the bottom, wired to the side view's thumb wheel.
  wheel: [424, 86, 'l', 150, Disc3], pointer: [440, 300, 'r', 300, Gauge], thumbside: [424, 466, 'l', 540, Disc3],
};
/** A callout: which part, its title, and what it is set to. */
export interface Callout { id: string; name: string; value: string; /** Where it sits, when not at its part's usual spot. */ spot?: string }
const cut = (t: string) => (t.length > 18 ? t.slice(0, 17) + '…' : t);

export function Mouse({ buttons, thumb, selected, pressed, profiles, onPick, callouts }: { buttons: Record<string, Action>; thumb: string; selected?: string; pressed: string[]; profiles: Profile[]; onPick?: (id: string) => void; /** Other callouts than the buttons. */ callouts?: Callout[] }) {
  const cls: Cls = id => 'part' + (selected === id ? ' sel' : '') + (pressed.includes(id) ? ' down' : '') + (onPick ? ' can' : '');
  const on: On = id => ({ onClick: () => onPick?.(id) });
  return (
    <svg className="mouse" viewBox={onPick ? '-66 -4 894 596' : '374 76 546 792'} role="group" aria-label="MX Master 3">
      <defs>
        <linearGradient id="mShell" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stopColor="var(--ms-hi)" /><stop offset=".55" stopColor="var(--ms-mid)" /><stop offset="1" stopColor="var(--ms-lo)" /></linearGradient>
        <linearGradient id="mWing" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stopColor="var(--ms-lo)" /><stop offset=".6" stopColor="var(--ms-mid)" /><stop offset="1" stopColor="var(--ms-dark)" /></linearGradient>
        <linearGradient id="mBase" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--ms-base)" /><stop offset=".45" stopColor="var(--ms-base)" /><stop offset="1" stopColor="var(--ms-dark)" /></linearGradient>
        <linearGradient id="mSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6f7375" /><stop offset=".3" stopColor="#e6e8e9" /><stop offset=".6" stopColor="#a5a9ab" /><stop offset="1" stopColor="#4e5254" /></linearGradient>
      </defs>
      {onPick ? <><g transform={TOP}><Top cls={cls} on={on} /></g><g transform={SIDE}><Side cls={cls} on={on} /></g></> : <Top cls={cls} on={on} />}
      {onPick && (callouts ?? Object.keys(PARTS).map((id): Callout => ({ id, name: PARTS[id].name, value: id === 'thumb' ? thumb : describe(buttons[id], profiles) }))).map(({ id, name, value, spot }) => {
        const [ax, ay, side, y, I] = SPOTS[spot ?? id];
        const x = side === 'l' ? LEFT : RIGHT, edge = side === 'l' ? LEFT + BOX_W : RIGHT, knee = edge + (side === 'l' ? 26 : -26);
        return (
          <g key={id} className={'callout' + (selected === id ? ' sel' : '')} role="button" tabIndex={0} aria-label={name} aria-pressed={selected === id} onClick={() => onPick(id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id); } }}>
            <path className="wire" d={`M${edge} ${y}L${knee} ${ay}H${ax}`} />
            <circle cx={ax} cy={ay} r={4} />
            <rect className="box" x={x} y={y - 37} width={BOX_W} height={74} rx={10} /><rect className="tint" x={x} y={y - 37} width={BOX_W} height={74} rx={10} />
            <text x={x + 15} y={y - 11} className="c-name">{name}</text>
            <I x={x + 14} y={y + 2} size={21} className="ico" />
            <text x={x + 44} y={y + 19} className="c-val">{cut(value)}</text>
            <ChevronRight x={x + BOX_W - 25} y={y + 4} size={17} className="ico" />
          </g>
        );
      })}
    </svg>
  );
}
