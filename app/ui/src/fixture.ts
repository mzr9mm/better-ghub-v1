import data from './fixture.json';
import type { AppState } from './api';
const d = data as any;
const subs: Record<string, ((p: unknown) => void)[]> = {};
const emit = (e: string, p: unknown) => (subs[e] ?? []).forEach(f => f(p));
const st: AppState = {
  keyboard: { connected: true, name: 'G915', link: 'Lightspeed', battery: { percent: 97, charging: false, detail: '4.16 V' } }, mouse: { connected: true, name: 'MX Master 3', link: 'Unifying', battery: { percent: 50, charging: false, detail: '' } },
  profile: 'default', bank: 0, exe: 'chrome.exe', phase: 'awake', dpi: 1300, ratchet: true, lights_off: false, hands_off: false, recording: false, ghub: false, options: false, fps: 0, notice: '', notice_id: 0, pressed: [], dpi_range: [200, 4000, 50],
};
const frame = () => emit('frame', d.layout.flatMap((k: any) => d.config.profiles[0].banks[0].lighting.keys[k.id]));
export function listen(e: string, cb: (p: unknown) => void) { (subs[e] ??= []).push(cb); if (e === 'frame') setTimeout(frame, 50); return () => {}; }
const slot = (i: number) => ({ index: i, enabled: true, valid: true, gkeys: [{ modifiers: 3, usage: 0x29 }, null, { modifiers: 0, usage: 60 }, { modifiers: 0, usage: 61 }, { modifiers: 0, usage: 62 }], light: { effect: 12, name: 'Custom per-key map', color: [0, 0, 0], period_ms: 0, intensity: 100 }, logo: { effect: 3, name: 'Colour cycle', color: [0, 0, 0], period_ms: 2100, intensity: 100 }, dim_secs: 120, off_secs: 120 });
export async function invoke(cmd: string, a: any = {}): Promise<unknown> {
  switch (cmd) {
    case "frame": return undefined;
    case 'loop_frames': return ((await import('./loops.json')).default as any)[a.lighting.overlay ?? a.lighting.effect];
    case 'boot': return { ...d, state: st };
    case 'get_config': return d.config;
    case 'set_bank': st.bank = a.bank; emit('state', { ...st }); return;
    case 'choose_profile': st.profile = a.id; emit('state', { ...st }); return;
    case 'window_exes': return ['chrome.exe', 'resolve.exe', 'explorer.exe', 'discord.exe'];
    case 'logs': return ['18:16:55.325  Keyboard connected', '18:16:55.683  Mouse connected'];
    case 'onboard_read': return { slots: [0, 1, 2].map(slot), active: 0, host: true, backups: ['g915-2026-11-30-181655.json'] };
    case 'record_stop': return [{ t: 'down', key: 'a' }, { t: 'delay', ms: 60 }, { t: 'up', key: 'a' }];
  }
}
