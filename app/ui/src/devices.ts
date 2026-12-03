// Which model stands for each connected device, and how it is drawn. Flat drawings only: no 3D, no scene.
import { useCallback, useState } from 'react';
import type { AppState, Config } from './api';

export type MouseColor = 'midgrey' | 'graphite' | 'palegrey';
/** The MX Master 3 and 3S share one shell; they differ in finishes. */
export type MouseModel = 'mx3' | 'mx3s' | 'g604';
export type KbModel = 'g915' | 'deathstalker' | 'mxkeys' | 'mxmini';

export const KB_MODELS: [KbModel, string][] = [['g915', 'G915'], ['mxkeys', 'MX Keys S'], ['mxmini', 'MX Keys Mini'], ['deathstalker', 'DeathStalker']];
export const MOUSE_MODELS: [MouseModel, string][] = [['mx3', 'MX Master 3'], ['mx3s', 'MX Master 3S'], ['g604', 'G604']];
/** The two official finishes of each mouse, light one first. */
export const FINISHES: Record<MouseModel, [MouseColor, string][]> = {
  mx3: [['midgrey', 'Mid Grey'], ['graphite', 'Graphite']],
  mx3s: [['palegrey', 'Pale Grey'], ['graphite', 'Graphite']],
  g604: [],
};
export const mouseModelOf = (name: string): MouseModel => /G604/i.test(name) ? 'g604' : /3S/i.test(name) ? 'mx3s' : 'mx3';
export const kbModelOf = (name: string): KbModel => /DeathStalker/i.test(name) ? 'deathstalker' : /MX Keys Mini/i.test(name) ? 'mxmini' : /MX Keys/i.test(name) ? 'mxkeys' : 'g915';

/** Mouse finish: the setting, or what the mouse reported, or the light one. */
export function finishOf(cfg: Config, st: AppState, model: MouseModel): MouseColor {
  const list = FINISHES[model];
  if (!list.length) return 'graphite';
  const want = cfg.mouse_color && cfg.mouse_color !== 'auto' ? cfg.mouse_color : st.mouse_color ?? list[0][0];
  // The light finish of one model stands for the light finish of the other (Mid Grey <-> Pale Grey).
  return want === 'graphite' ? 'graphite' : list[0][0];
}

/** Picture swap: 'auto' follows the connected device; a model forces that drawing. Kept in this window only. */
export function usePicture<T extends string>(key: 'kb' | 'mouse'): [T | 'auto', (v: T | 'auto') => void] {
  const k = 'bgh.picture.' + key;
  const [v, setV] = useState<T | 'auto'>(() => (localStorage.getItem(k) as T | null) ?? 'auto');
  const set = useCallback((n: T | 'auto') => { if (n === 'auto') localStorage.removeItem(k); else localStorage.setItem(k, n); setV(n); }, [k]);
  return [v, set];
}
