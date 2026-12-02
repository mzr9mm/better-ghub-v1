// What a control can be set to, in the five lists G HUB users know: commands (shortcuts by name),
// keys, actions (other apps), macros and system. Every entry is an ordinary action, so the engine
// needs nothing new for them and they can still be edited by hand.
import type { Action } from './api';
import { QUICK } from './quick';

export interface Item { name: string; a: Action; find?: string; /** Entry whose details are filled in below (path, profile...). */ open?: boolean }
export type Group = { name: string; items: Item[]; note?: string };
const K = (...keys: string[]): Action => ({ type: 'keys', keys });
const MB = (button: string): Action => ({ type: 'mouse', button });
const q = (g: string) => QUICK.filter(x => x.group === g).map(x => ({ name: x.name, a: x.a, find: x.find }));

export const COMMANDS: Group[] = [
  { name: 'Productivity', items: [{ name: 'Open Task Manager', a: K('lctrl', 'lshift', 'esc') }, ...q('Recommended')] },
  { name: 'Windows', items: q('Windows') },
  { name: 'Editing', items: q('Editing') },
  { name: 'Browser', items: q('Browser') },
];

/** Apps with their own shortcuts. Teams, Zoom, Meet, Game Bar and Steam work as they come;
 *  Discord and OBS have no default shortcuts, so they get F13 to F19, which no keyboard has. */
export const ACTIONS: Group[] = [
  { name: 'Windows', items: [{ name: 'Microphone mute', a: { type: 'micMute' }, find: 'mic mute talk' }] },
  {
    name: 'Discord', note: 'Discord has no shortcuts until you set them. In Discord: User Settings, Keybinds, Add a keybind, choose the action, click the shortcut box and press this key.',
    items: [{ name: 'Toggle mute', a: K('f13'), find: 'discord' }, { name: 'Toggle deafen', a: K('f14'), find: 'discord' }, { name: 'Push to talk', a: K('f15'), find: 'discord ptt' }],
  },
  {
    name: 'OBS Studio', note: 'In OBS: Settings, Hotkeys, click the box next to the action and press this key.',
    items: [{ name: 'Start / stop recording', a: K('f16'), find: 'obs record' }, { name: 'Start / stop streaming', a: K('f17'), find: 'obs stream' }, { name: 'Save replay buffer', a: K('f18'), find: 'obs replay clip' }, { name: 'Mute microphone in OBS', a: K('f19'), find: 'obs mic' }],
  },
  { name: 'Microsoft Teams', items: [{ name: 'Mute / unmute', a: K('lctrl', 'lshift', 'm'), find: 'teams' }, { name: 'Camera on / off', a: K('lctrl', 'lshift', 'o'), find: 'teams video' }, { name: 'Raise hand', a: K('lctrl', 'lshift', 'k'), find: 'teams' }, { name: 'Leave call', a: K('lctrl', 'lshift', 'h'), find: 'teams hang up' }] },
  { name: 'Zoom', items: [{ name: 'Mute / unmute', a: K('lalt', 'a'), find: 'zoom' }, { name: 'Camera on / off', a: K('lalt', 'v'), find: 'zoom video' }, { name: 'Share screen', a: K('lalt', 's'), find: 'zoom' }] },
  { name: 'Google Meet', items: [{ name: 'Mute / unmute', a: K('lctrl', 'd'), find: 'meet' }, { name: 'Camera on / off', a: K('lctrl', 'e'), find: 'meet video' }] },
  { name: 'Xbox Game Bar', items: [{ name: 'Open Game Bar', a: K('lwin', 'g'), find: 'xbox' }, { name: 'Record that', a: K('lwin', 'lalt', 'g'), find: 'xbox clip' }, { name: 'Start / stop recording', a: K('lwin', 'lalt', 'r'), find: 'xbox' }, { name: 'Screenshot', a: K('lwin', 'lalt', 'prtsc'), find: 'xbox' }] },
  { name: 'Steam', items: [{ name: 'Steam overlay', a: K('lshift', 'tab'), find: 'steam' }, { name: 'Screenshot', a: K('f12'), find: 'steam' }] },
];

export const SYSTEM: Group[] = [
  { name: 'Launch application', items: [{ name: 'Open an app, file or link', a: { type: 'launch', target: '', args: '' }, open: true, find: 'run start exe url' }, { name: 'PowerShell command', a: { type: 'command', command: '' }, open: true, find: 'script' }] },
  { name: 'Audio', items: [{ name: 'Volume up', a: K('volup') }, { name: 'Volume down', a: K('voldown') }, { name: 'Volume mute', a: K('mute') }, { name: 'Microphone mute', a: { type: 'micMute' }, find: 'mic' }] },
  { name: 'Media', items: [{ name: 'Play / pause', a: K('play') }, { name: 'Stop', a: K('stop') }, { name: 'Previous track', a: K('prev') }, { name: 'Next track', a: K('next') }] },
  { name: 'OS', items: [{ name: 'Lock', a: K('lwin', 'l'), find: 'lock screen' }, { name: 'File Explorer', a: K('lwin', 'e') }, { name: 'Settings', a: K('lwin', 'i') }, { name: 'Windows search', a: K('lwin', 's') }, { name: 'Calculator', a: K('calc') }, { name: 'Screen snip', a: K('lwin', 'lshift', 's') }, { name: 'Show / hide desktop', a: K('lwin', 'd') }] },
  { name: 'Mouse', items: [{ name: 'Primary click', a: MB('left') }, { name: 'Secondary click', a: MB('right') }, { name: 'Middle click', a: MB('middle') }, { name: 'Back', a: MB('back') }, { name: 'Forward', a: MB('forward') }, { name: 'DPI cycle', a: { type: 'dpiCycle', steps: [800, 1200, 2000] }, open: true }, { name: 'DPI while held', a: { type: 'dpiShift', dpi: 400 }, open: true, find: 'dpi shift sniper' }, { name: 'Ratchet / free spin', a: { type: 'wheelMode' }, find: 'wheel' }] },
  { name: 'Device', items: [{ name: 'Switch profile', a: { type: 'profile', id: 'default' }, open: true }, { name: 'Switch M bank', a: { type: 'bank', bank: 0 }, open: true }, { name: 'Lights on / off', a: { type: 'lightsToggle' } }] },
  { name: 'Editing', items: q('Editing').slice(0, 5) },
];

const same = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);
/** Is `a` this entry? Entries with details match on their kind. */
export const isItem = (it: Item, a: Action) => (it.open ? it.a.type === a.type : same(it.a, a));
export type ATab = 'commands' | 'keys' | 'actions' | 'macros' | 'system';
export const LISTS: Record<'commands' | 'actions' | 'system', Group[]> = { commands: COMMANDS, actions: ACTIONS, system: SYSTEM };
/** The list an action is found in, to open there. */
export function tabOf(a: Action): ATab {
  if (a.type === 'macro' || a.type === 'text') return 'macros';
  for (const t of ['actions', 'commands', 'system'] as const) if (LISTS[t].some(g => g.items.some(i => isItem(i, a)))) return t;
  if (a.type === 'keys') return 'keys';
  return a.type === 'default' || a.type === 'disabled' ? 'commands' : 'system';
}
/** A readable name for an action found in the lists. */
export function itemName(a: Action): string | undefined {
  for (const t of ['actions', 'commands', 'system'] as const) {
    for (const g of LISTS[t]) {
      const i = g.items.find(i => !i.open && same(i.a, a));
      if (i) return t === 'actions' && g.name !== 'Windows' ? `${g.name}: ${i.name}` : i.name;
    }
  }
  return undefined;
}
