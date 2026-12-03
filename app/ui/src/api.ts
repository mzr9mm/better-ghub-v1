import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';
import { quickName } from './quick';
import { itemName } from './assign';

export type Rgb = [number, number, number];
export type Step = { t: 'down' | 'up'; key: string } | { t: 'delay'; ms: number } | { t: 'text'; text: string };
export type Action =
  | { type: 'default' } | { type: 'disabled' } | { type: 'wheelMode' } | { type: 'lightsToggle' } | { type: 'gameMode' } | { type: 'micMute' }
  | { type: 'keys'; keys: string[] }
  | { type: 'macro'; steps: Step[]; repeat: 'once' | 'hold' | 'toggle' }
  | { type: 'text'; text: string }
  | { type: 'launch'; target: string; args: string }
  | { type: 'command'; command: string }
  | { type: 'mouse'; button: string }
  | { type: 'profile'; id: string }
  | { type: 'bank'; bank: number }
  | { type: 'dpiCycle'; steps: number[] }
  | { type: 'dpiShift'; dpi: number }
  | { type: 'gesture'; tap: Action; up: Action; down: Action; left: Action; right: Action };
export interface Lighting { mode: 'keys' | 'effect' | 'onboard' | 'off'; keys: Record<string, Rgb>; effect: string; speed: number; a: Rgb; b: Rgb; overlay?: string | null }
export interface Bank { lighting: Lighting; gkeys: Action[]; remaps: Record<string, Action> }
export interface MouseCfg {
  dpi: number; ratchet: boolean; smartshift: boolean; threshold: number; wheel_invert: boolean;
  thumb: string; thumb_speed: number; thumb_invert: boolean; thumb_left: Action; thumb_right: Action; buttons: Record<string, Action>;
}
export interface Profile { id: string; name: string; apps: string[]; banks: Bank[]; mouse: MouseCfg; disabled_keys: string[]; game_keys?: string[]; game_gkeys?: number[] }
export interface Config {
  theme: string; auto_switch: boolean; start_hidden: boolean; brightness: number;
  sleep: { dim_secs: number; dim_level: number; off_secs: number; off_anim: string };
  presets: { name: string; keys: Record<string, Rgb>; lighting?: Lighting | null }[]; favorites: string[]; profiles: Profile[];
  mouse_color: 'auto' | 'midgrey' | 'graphite' | 'palegrey';
  /** A profile locked by the owner: kept whatever app is in front, and after a restart. */
  lock?: string | null;
}
export interface Battery { percent: number; charging: boolean; detail: string }
export interface Device { connected: boolean; name: string; link: string; battery: Battery | null; firmware?: string | null; /** Recognised and shown, not set up by the app yet. */ view_only?: boolean }
export interface AppState {
  keyboard: Device; mouse: Device; profile: string; bank: number; exe: string; phase: 'awake' | 'dim' | 'off'; dpi: number; ratchet: boolean;
  lights_off: boolean; hands_off: boolean; recording: boolean; game_mode: boolean; ghub: boolean; options: boolean; fps: number; notice: string; notice_id: number; pressed: string[];
  /** Connected mouse's DPI: lowest, highest, step. */
  dpi_range: [number, number, number];
  /** Finish of the connected mouse, when known. */
  mouse_color?: 'midgrey' | 'graphite' | 'palegrey' | null;
}
export interface Key { id: string; label: string; led: number; scan: number; x: number; y: number; w: number; h: number; group: string }
export interface Boot { config: Config; state: AppState; layout: Key[]; presets: { id: string; name: string; keys: Record<string, Rgb> }[]; extra: [string, string][]; autostart: boolean }
export interface BoardLight { effect: number; name: string; color: Rgb; period_ms: number; intensity: number }
export interface Slot { index: number; enabled: boolean; valid: boolean; gkeys: ({ modifiers: number; usage: number } | null)[]; light: BoardLight; logo: BoardLight; dim_secs: number; off_secs: number }
export interface Memory { slots: Slot[]; active: number; host: boolean; backups: string[] }

const native = '__TAURI_INTERNALS__' in window;

/** In a plain browser (design work) a fixture stands in for the engine; it is stripped from the release build. */
export async function invoke<T = void>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (native) return tauriInvoke<T>(cmd, args);
  if (import.meta.env.DEV) return (await import('./fixture')).invoke(cmd, args) as T;
  throw new Error('Better G-Hub must run as an app.');
}
export async function listen<T>(event: string, cb: (p: T) => void): Promise<() => void> {
  if (native) return tauriListen<T>(event, e => cb(e.payload));
  if (import.meta.env.DEV) return (await import('./fixture')).listen(event, cb as (p: unknown) => void);
  return () => {};
}

export const hex = (c: Rgb) => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const unhex = (s: string): Rgb => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as Rgb;

const CODES: Record<string, string> = {
  Escape: 'esc', PrintScreen: 'prtsc', ScrollLock: 'scrlk', Pause: 'pause', Backquote: 'grave', Minus: 'minus', Equal: 'equal', Backspace: 'bksp', Insert: 'ins', Home: 'home', PageUp: 'pgup',
  NumLock: 'numlk', NumpadDivide: 'kpdiv', NumpadMultiply: 'kpmul', NumpadSubtract: 'kpsub', NumpadAdd: 'kpadd', NumpadEnter: 'kpenter', NumpadDecimal: 'kpdot', Tab: 'tab', BracketLeft: 'lbrack', BracketRight: 'rbrack',
  Enter: 'enter', Delete: 'del', End: 'end', PageDown: 'pgdn', CapsLock: 'caps', Semicolon: 'semi', Quote: 'quote', Backslash: 'bslash', ShiftLeft: 'lshift', ShiftRight: 'rshift', Comma: 'comma', Period: 'dot', Slash: 'slash',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ControlLeft: 'lctrl', ControlRight: 'rctrl', MetaLeft: 'lwin', MetaRight: 'rwin', AltLeft: 'lalt', AltRight: 'ralt', Space: 'space', ContextMenu: 'menu',
  AudioVolumeUp: 'volup', AudioVolumeDown: 'voldown', AudioVolumeMute: 'mute', MediaPlayPause: 'play', MediaTrackNext: 'next', MediaTrackPrevious: 'prev',
};
export function codeToId(code: string): string | null {
  if (CODES[code]) return CODES[code];
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1].toLowerCase();
  m = /^Digit(\d)$/.exec(code); if (m) return m[1];
  m = /^Numpad(\d)$/.exec(code); if (m) return 'kp' + m[1];
  m = /^(F\d{1,2})$/.exec(code); if (m) return m[1].toLowerCase();
  return null;
}
const NAMES: Record<string, string> = {
  lctrl: 'Ctrl', rctrl: 'Right Ctrl', lshift: 'Shift', rshift: 'Right Shift', lalt: 'Alt', ralt: 'AltGr', lwin: 'Win', rwin: 'Right Win', bksp: 'Backspace', enter: 'Enter', space: 'Space', esc: 'Esc', grave: '`', minus: '-', equal: '=',
  lbrack: '[', rbrack: ']', semi: ';', quote: "'", bslash: '\\', comma: ',', dot: '.', slash: '/', up: 'Up', down: 'Down', left: 'Left', right: 'Right', kpenter: 'Num Enter', kpadd: 'Num +', kpsub: 'Num -', kpmul: 'Num *', kpdiv: 'Num /', kpdot: 'Num .',
  numlk: 'Num Lock', caps: 'Caps Lock', tab: 'Tab', menu: 'Menu', prtsc: 'Print Screen', scrlk: 'Scroll Lock', del: 'Delete', ins: 'Insert', home: 'Home', end: 'End', pgup: 'Page Up', pgdn: 'Page Down',
  bright: 'Brightness key', logo: 'Logo',
};
let extra: Record<string, string> = {};
export const setExtra = (x: [string, string][]) => { extra = Object.fromEntries(x); };
export function keyName(id: string): string {
  if (NAMES[id]) return NAMES[id];
  if (extra[id]) return extra[id];
  if (/^kp\d$/.test(id)) return 'Num ' + id[2];
  return id.toUpperCase();
}
export function describe(a: Action | undefined, profiles: Profile[] = []): string {
  if (!a) return 'Default';
  const q = itemName(a) ?? quickName(a);
  if (q) return q;
  switch (a.type) {
    case 'default': return 'Default';
    case 'disabled': return 'Disabled';
    case 'keys': return a.keys.length ? a.keys.map(keyName).join(' + ') : 'No keys chosen';
    case 'macro': return `Macro, ${a.steps.filter(s => s.t !== 'delay').length} steps`;
    case 'text': return a.text ? `Type "${a.text.slice(0, 18)}${a.text.length > 18 ? '…' : ''}"` : 'Type text';
    case 'launch': return a.target ? 'Open ' + (a.target.split(/[\\/]/).filter(Boolean).pop() ?? a.target) : 'Open app';
    case 'command': return 'PowerShell';
    case 'mouse': return a.button[0].toUpperCase() + a.button.slice(1) + ' click';
    case 'profile': return 'Profile: ' + (profiles.find(p => p.id === a.id)?.name ?? '?');
    case 'bank': return `Switch to M${a.bank + 1}`;
    case 'dpiCycle': return 'Cycle DPI';
    case 'dpiShift': return `Hold for ${a.dpi} DPI`;
    case 'wheelMode': return 'Ratchet / free spin';
    case 'lightsToggle': return 'Lights on / off';
    case 'gameMode': return 'Game mode on / off';
    case 'micMute': return 'Microphone mute';
    case 'gesture': return 'Gestures';
  }
}
const MODS = ['Ctrl', 'Shift', 'Alt', 'Win', 'R Ctrl', 'R Shift', 'AltGr', 'R Win'];
/** HID usage from the keyboard's memory, as text. */
export function usageName(b: { modifiers: number; usage: number } | null, layout: Key[]): string {
  if (!b) return 'None';
  const k = layout.find(k => (k.led <= 0x62 && k.led + 3 === b.usage) || (k.led >= 0x68 && k.led <= 0x6f && k.led + 0x78 === b.usage));
  return [...MODS.filter((_, i) => (b.modifiers >> i) & 1), k ? keyName(k.id) : b.usage ? '0x' + b.usage.toString(16) : ''].filter(Boolean).join(' + ');
}
export function toUsage(keys: string[], layout: Key[]): { modifiers: number; usage: number } | null {
  const order = ['lctrl', 'lshift', 'lalt', 'lwin', 'rctrl', 'rshift', 'ralt', 'rwin'];
  let modifiers = 0, usage = 0;
  for (const id of keys) {
    const m = order.indexOf(id);
    if (m >= 0) { modifiers |= 1 << m; continue; }
    const k = layout.find(k => k.id === id);
    if (k && k.led <= 0x62) usage = k.led + 3;
  }
  return modifiers || usage ? { modifiers, usage } : null;
}
