import { cleanTypedName } from './menu';

/** What the launcher remembers on this machine. No accounts: it lives in localStorage and can be wiped by the browser. */
export interface Profile {
  name: string;
  /** Index into the bean colours, or -1 for "whatever the room gives me". */
  color: number;
}
export type Quality = 'low' | 'normal' | 'high';
/** stage: a live 3D diorama of the game in focus; plaza: a 3D island with a portal per game, walk a bean between them. */
export type Look = 'stage' | 'plaza';
export const LOOKS: readonly Look[] = ['stage', 'plaza'];
export interface Settings {
  quality: Quality;
  showFps: boolean;
  look: Look;
  sound: boolean;
}
export interface RecentPlayer {
  name: string;
  /** ms since epoch. */
  lastSeen: number;
  /** Times met in a room. */
  met: number;
  /** The colour of their bean the last time, or -1. */
  color: number;
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const KEY = 'party.launcher.v1';
const RECENT_MAX = 30;

interface Saved {
  profile: Profile;
  settings: Settings;
  recent: RecentPlayer[];
  lastGame: string | null;
}

const DEFAULTS = (): Saved => ({ profile: { name: '', color: -1 }, settings: { quality: 'normal', showFps: true, look: 'plaza', sound: true }, recent: [], lastGame: null });

/** Pixel ratio cap per quality level: the draw size is fixed by the player's choice, never changed automatically. */
export const QUALITY_PIXEL_CAP: Record<Quality, number> = { low: 1, normal: 1.5, high: 2 };

export class LauncherStore {
  private data: Saved;

  constructor(private readonly storage: StorageLike | null) {
    this.data = DEFAULTS();
    if (!storage) return;
    try {
      const raw = storage.getItem(KEY);
      if (raw) this.data = this.sanitize(JSON.parse(raw));
    } catch {
      // Unreadable or blocked: start fresh.
    }
  }

  private sanitize(x: unknown): Saved {
    const d = DEFAULTS();
    if (typeof x !== 'object' || x === null) return d;
    const o = x as Record<string, unknown>;
    const p = (o.profile ?? {}) as Record<string, unknown>;
    if (typeof p.name === 'string') d.profile.name = cleanTypedName(p.name);
    if (typeof p.color === 'number' && Number.isInteger(p.color) && p.color >= -1 && p.color < 8) d.profile.color = p.color;
    const s = (o.settings ?? {}) as Record<string, unknown>;
    if (s.quality === 'low' || s.quality === 'normal' || s.quality === 'high') d.settings.quality = s.quality;
    if (typeof s.showFps === 'boolean') d.settings.showFps = s.showFps;
    if (LOOKS.includes(s.look as Look)) d.settings.look = s.look as Look;
    if (typeof s.sound === 'boolean') d.settings.sound = s.sound;
    if (Array.isArray(o.recent)) {
      for (const r of o.recent.slice(0, RECENT_MAX)) {
        const q = r as Record<string, unknown>;
        // Computer players of a test room used to be noted down as people.
        if (typeof q?.name === 'string' && !/^Bot \d+$/.test(q.name) && typeof q.lastSeen === 'number' && typeof q.met === 'number') d.recent.push({ name: cleanTypedName(q.name), lastSeen: q.lastSeen, met: Math.max(1, Math.floor(q.met)), color: typeof q.color === 'number' && q.color >= 0 && q.color < 8 ? Math.floor(q.color) : -1 });
      }
    }
    if (typeof o.lastGame === 'string') d.lastGame = o.lastGame;
    return d;
  }

  private save(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Storage may be blocked or full; nothing is remembered.
    }
  }

  get profile(): Profile {
    return { ...this.data.profile };
  }
  get settings(): Settings {
    return { ...this.data.settings };
  }
  get recent(): readonly RecentPlayer[] {
    return this.data.recent;
  }
  get lastGame(): string | null {
    return this.data.lastGame;
  }

  setProfile(p: Partial<Profile>): void {
    const next = { ...this.data.profile, ...p };
    next.name = cleanTypedName(next.name);
    this.data.profile = next;
    this.save();
  }
  setSettings(s: Partial<Settings>): void {
    this.data.settings = { ...this.data.settings, ...s };
    this.save();
  }
  setLastGame(id: string): void {
    this.data.lastGame = id;
    this.save();
  }

  /** Notes the people met in a room (not the player themself). Newest first. */
  meet(people: readonly { name: string; color: number }[], now: number): void {
    const self = this.data.profile.name;
    for (const p of people) {
      const name = cleanTypedName(p.name);
      if (!name || name === self) continue;
      const i = this.data.recent.findIndex((r) => r.name === name);
      const old = i >= 0 ? this.data.recent.splice(i, 1)[0] : null;
      this.data.recent.unshift({ name, lastSeen: now, met: (old?.met ?? 0) + 1, color: p.color });
    }
    this.data.recent.length = Math.min(this.data.recent.length, RECENT_MAX);
    this.save();
  }
}

/** "5 phút trước", "hôm qua"... for the friends page. */
export function ago(thenMs: number, nowMs: number): string {
  const s = Math.max(0, Math.floor((nowMs - thenMs) / 1000));
  if (s < 60) return 'vừa xong';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const d = Math.floor(hr / 24);
  return d === 1 ? 'hôm qua' : `${d} ngày trước`;
}
