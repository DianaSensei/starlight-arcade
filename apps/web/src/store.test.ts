import { describe, expect, it } from 'vitest';
import { ago, LauncherStore } from './store';

const memory = (init?: string) => {
  const m = new Map<string, string>();
  if (init !== undefined) m.set('party.launcher.v1', init);
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('LauncherStore', () => {
  it('starts with defaults and remembers changes', () => {
    const mem = memory();
    const s = new LauncherStore(mem);
    expect(s.profile).toEqual({ name: '', color: -1 });
    expect(s.settings).toEqual({ quality: 'normal', showFps: true, look: 'plaza', sound: true });
    s.setProfile({ name: '  An  ', color: 3 });
    s.setSettings({ quality: 'low' });
    s.setLastGame('stars');
    const again = new LauncherStore(mem);
    expect(again.profile).toEqual({ name: 'An', color: 3 });
    expect(again.settings.quality).toBe('low');
    expect(again.lastGame).toBe('stars');
  });

  it('ignores damaged or hostile saved data', () => {
    expect(new LauncherStore(memory('not json')).profile.name).toBe('');
    const bad = JSON.stringify({ profile: { name: 'x'.repeat(100), color: 99 }, settings: { quality: 'ultra', showFps: 'yes' }, recent: [{ name: 1 }, { name: 'Bo', lastSeen: 5, met: 2 }, { name: 'Cy', lastSeen: 4, met: 1, color: 99 }, { name: 'Bot 2', lastSeen: 5, met: 9 }] });
    const s = new LauncherStore(memory(bad));
    expect(s.profile).toEqual({ name: 'x'.repeat(16), color: -1 });
    expect(s.settings).toEqual({ quality: 'normal', showFps: true, look: 'plaza', sound: true });
    // The computer players an older version noted down are left out.
    expect(s.recent).toEqual([{ name: 'Bo', lastSeen: 5, met: 2, color: -1 }, { name: 'Cy', lastSeen: 4, met: 1, color: -1 }]);
  });

  it('works with no storage at all', () => {
    const s = new LauncherStore(null);
    s.setProfile({ name: 'An' });
    expect(s.profile.name).toBe('An');
  });

  it('keeps the newest met players first, counts meetings, skips the player themself', () => {
    const s = new LauncherStore(null);
    s.setProfile({ name: 'An' });
    s.meet([{ name: 'Bo', color: 1 }, { name: 'Cy', color: 2 }, { name: 'An', color: 3 }], 10);
    s.meet([{ name: 'Bo', color: 4 }], 20);
    expect(s.recent.map((r) => r.name)).toEqual(['Bo', 'Cy']);
    expect(s.recent[0]).toEqual({ name: 'Bo', lastSeen: 20, met: 2, color: 4 });
  });

  it('says how long ago', () => {
    expect(ago(0, 30_000)).toBe('vừa xong');
    expect(ago(0, 5 * 60_000)).toBe('5 phút trước');
    expect(ago(0, 3 * 3_600_000)).toBe('3 giờ trước');
    expect(ago(0, 86_400_000)).toBe('hôm qua');
    expect(ago(0, 3 * 86_400_000)).toBe('3 ngày trước');
  });
});
