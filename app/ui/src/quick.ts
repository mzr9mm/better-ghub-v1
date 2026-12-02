// Ready-made actions and gesture sets, after the ones Logi Options+ offers. Each is an ordinary
// action (keys, media key, mouse button), so the engine needs nothing new and they can be edited.
import type { Action } from './api';

const K = (...keys: string[]): Action => ({ type: 'keys', keys });
const MB = (button: string): Action => ({ type: 'mouse', button });

export interface Quick { name: string; a: Action; group: 'Recommended' | 'Windows' | 'Editing' | 'Media' | 'Browser' | 'Mouse'; find?: string }

export const QUICK: Quick[] = [
  { name: 'Task view', a: K('lwin', 'tab'), group: 'Recommended' },
  { name: 'Show / hide desktop', a: K('lwin', 'd'), group: 'Recommended' },
  { name: 'Screen snip', a: K('lwin', 'lshift', 's'), group: 'Recommended', find: 'screenshot capture' },
  { name: 'Print screen', a: K('prtsc'), group: 'Recommended' },
  { name: 'Switch application', a: K('lalt', 'tab'), group: 'Recommended', find: 'alt tab' },
  { name: 'Action center', a: K('lwin', 'a'), group: 'Windows', find: 'quick settings' },
  { name: 'Notifications', a: K('lwin', 'n'), group: 'Windows' },
  { name: 'Desktop left', a: K('lctrl', 'lwin', 'left'), group: 'Windows', find: 'virtual' },
  { name: 'Desktop right', a: K('lctrl', 'lwin', 'right'), group: 'Windows', find: 'virtual' },
  { name: 'Maximize window', a: K('lwin', 'up'), group: 'Windows' },
  { name: 'Minimize window', a: K('lwin', 'down'), group: 'Windows' },
  { name: 'Snap window left', a: K('lwin', 'left'), group: 'Windows' },
  { name: 'Snap window right', a: K('lwin', 'right'), group: 'Windows' },
  { name: 'Snap layouts', a: K('lwin', 'z'), group: 'Windows', find: 'arrange' },
  { name: 'Close window', a: K('lalt', 'f4'), group: 'Windows' },
  { name: 'Lock', a: K('lwin', 'l'), group: 'Windows' },
  { name: 'File Explorer', a: K('lwin', 'e'), group: 'Windows', find: 'this pc' },
  { name: 'Windows search', a: K('lwin', 's'), group: 'Windows' },
  { name: 'Copilot', a: K('lwin', 'c'), group: 'Windows' },
  { name: 'Emoji', a: K('lwin', 'dot'), group: 'Windows', find: 'emojis menu' },
  { name: 'Dictation', a: K('lwin', 'h'), group: 'Windows', find: 'voice typing' },
  { name: 'Input language', a: K('lwin', 'space'), group: 'Windows', find: 'keyboard layout' },
  { name: 'Calculator', a: K('calc'), group: 'Windows' },
  { name: 'Copy', a: K('lctrl', 'c'), group: 'Editing' },
  { name: 'Cut', a: K('lctrl', 'x'), group: 'Editing' },
  { name: 'Paste', a: K('lctrl', 'v'), group: 'Editing' },
  { name: 'Clipboard history', a: K('lwin', 'v'), group: 'Editing' },
  { name: 'Undo', a: K('lctrl', 'z'), group: 'Editing' },
  { name: 'Redo', a: K('lctrl', 'y'), group: 'Editing' },
  { name: 'Select all', a: K('lctrl', 'a'), group: 'Editing' },
  { name: 'Zoom in', a: K('lctrl', 'equal'), group: 'Editing' },
  { name: 'Zoom out', a: K('lctrl', 'minus'), group: 'Editing' },
  { name: 'Right Ctrl', a: K('rctrl'), group: 'Editing' },
  { name: 'Play / pause', a: K('play'), group: 'Media' },
  { name: 'Next track', a: K('next'), group: 'Media' },
  { name: 'Previous track', a: K('prev'), group: 'Media' },
  { name: 'Volume up', a: K('volup'), group: 'Media' },
  { name: 'Volume down', a: K('voldown'), group: 'Media' },
  { name: 'Mute / unmute', a: K('mute'), group: 'Media' },
  { name: 'New browser tab', a: K('lctrl', 't'), group: 'Browser' },
  { name: 'Close tab', a: K('lctrl', 'w'), group: 'Browser' },
  { name: 'Reopen closed tab', a: K('lctrl', 'lshift', 't'), group: 'Browser' },
  { name: 'Next tab', a: K('lctrl', 'tab'), group: 'Browser' },
  { name: 'Previous tab', a: K('lctrl', 'lshift', 'tab'), group: 'Browser' },
  { name: 'Back', a: MB('back'), group: 'Mouse' },
  { name: 'Forward', a: MB('forward'), group: 'Mouse' },
  { name: 'Middle button', a: MB('middle'), group: 'Mouse' },
  { name: 'Right click', a: MB('right'), group: 'Mouse' },
  { name: 'Ratchet / free spin', a: { type: 'wheelMode' }, group: 'Mouse', find: 'shift wheel mode' },
  { name: 'Do nothing', a: { type: 'disabled' }, group: 'Mouse', find: 'disabled' },
];

type G = Extract<Action, { type: 'gesture' }>;
const gest = (tap: Action, up: Action, down: Action, left: Action, right: Action): G => ({ type: 'gesture', tap, up, down, left, right });

/** Gesture button sets: click, then up, down, left, right. */
export const GESTURES: { name: string; a: G }[] = [
  { name: 'Windows management', a: gest(K('lwin', 'tab'), K('lwin', 'up'), K('lwin', 'down'), K('lwin', 'left'), K('lwin', 'right')) },
  { name: 'Virtual desktops', a: gest(K('lwin', 'tab'), K('lwin', 'tab'), K('lwin', 'd'), K('lctrl', 'lwin', 'left'), K('lctrl', 'lwin', 'right')) },
  { name: 'Media controls', a: gest(K('play'), K('volup'), K('voldown'), K('prev'), K('next')) },
  { name: 'App navigation', a: gest(K('lalt', 'tab'), K('lctrl', 'lshift', 't'), K('lctrl', 'w'), K('lalt', 'left'), K('lalt', 'right')) },
  { name: 'Zoom', a: gest(K('lctrl', '0'), K('lctrl', 'equal'), K('lctrl', 'minus'), K('lctrl', 'lshift', 'tab'), K('lctrl', 'tab')) },
  { name: 'Arrange windows', a: gest(K('lwin', 'z'), K('lwin', 'up'), K('lwin', 'down'), K('lwin', 'left'), K('lwin', 'right')) },
];

const same = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);
export function quickName(a: Action | undefined): string | undefined {
  if (!a) return undefined;
  if (a.type === 'gesture') return GESTURES.find(g => same(g.a, a))?.name;
  return QUICK.find(q => same(q.a, a))?.name;
}
