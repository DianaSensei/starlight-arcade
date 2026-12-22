import { GAME_IDS, type GameId } from '@starlight/party-sim';
import type { PublicRoom } from './ui/launcher/ctx';

const NAME_KEY = 'party.name';
const NAME_MAX = 16;

/** Where the party server is when the page does not say: the same machine that served the page, port 8789. */
export function defaultServerBase(loc: Pick<Location, 'protocol' | 'hostname'>): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.hostname}:8789/party`;
}

/** The address of one room: `base` is `ws://host:port/party`. */
export const roomUrl = (base: string, code: string): string => `${base.replace(/\/$/, '')}/${code}`;

/** What the page shows while a name is typed: trimmed and cut to length. */
export const cleanTypedName = (raw: string): string => raw.trim().slice(0, NAME_MAX);

export function savedName(): string {
  try {
    return cleanTypedName(localStorage.getItem(NAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage may be blocked; the name is just not remembered.
  }
}

/** The address of the public room list: `base` is `ws://host:port/party`. */
export function roomsUrl(base: string): string {
  return base.replace(/^ws/, 'http').replace(/\/party\/?$/, '') + '/rooms';
}

/** Checks the server's answer to the public room list; anything odd is dropped, never trusted. */
export function parseRooms(raw: unknown): PublicRoom[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PublicRoom[] = [];
  for (const r of raw.slice(0, 50)) {
    const o = r as Record<string, unknown>;
    if (typeof o?.code !== 'string' || typeof o.game !== 'string' || typeof o.players !== 'number' || typeof o.max !== 'number') continue;
    if (!(GAME_IDS as readonly string[]).includes(o.game)) continue;
    out.push({ code: o.code.slice(0, 8), game: o.game as GameId, players: o.players, max: o.max, inRound: o.inRound === true, host: typeof o.host === 'string' ? o.host.slice(0, 16) : '' });
  }
  return out;
}
