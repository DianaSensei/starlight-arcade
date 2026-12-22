/**
 * Wire protocol of the party game: JSON text messages over a WebSocket. Pure types and functions, no sockets, no DOM.
 * The server never trusts a client message; `parseClientMessage` is the single gate. A client is more trusting of the
 * server but still survives garbage: `parseServerMessage` returns null for anything malformed.
 *
 * A WebSocket is TCP: nothing is lost or reordered, but a bad link shows up as a stall followed by a burst. So every
 * snapshot is complete (no deltas) and inputs carry a sequence number.
 */
import { GAME_IDS, type GameId, type Placement, type RoundEvent } from '@starlight/party-sim';

/** Bumped on any incompatible change. A server refuses a client with a different number. */
export const PROTOCOL_VERSION = 10;
/** Longest raw client message the server will parse, in UTF-16 units. */
export const MAX_CLIENT_MESSAGE_CHARS = 1024;
/** The server sends a snapshot every this many ticks. */
export const SNAPSHOT_EVERY_TICKS = 1;
/** Most inputs in one `input` message; the client sends its latest few unacknowledged ones each time. */
export const MAX_INPUTS_PER_MESSAGE = 6;
/** How many unacknowledged inputs a client repeats in each message. */
export const INPUT_REDUNDANCY = 3;
/** Longest player name, characters. */
export const NAME_MAX = 16;

export type Phase = 'lobby' | 'countdown' | 'playing' | 'results';
const PHASES: readonly string[] = ['lobby', 'countdown', 'playing', 'results'];

/** One input, as sent. `seq` grows by one per client tick. */
export interface WireInput {
  seq: number;
  mx: number;
  mz: number;
  shove: boolean;
  dash: boolean;
}

export type ClientMessage =
  /** `color`: the bean colour asked for (0..7). `pub`: the first player to join says whether the room is listed publicly. */
  | { t: 'hello'; v: number; name: string; resume?: string; color?: number; pub?: boolean }
  | { t: 'ready'; on: boolean }
  /** The room's host chooses the game for the next round (lobby only). */
  | { t: 'pick'; game: GameId }
  /** The host sets a cup of this many rounds (0: no cup, else 3 or 5) in the lobby, before the first round of one. */
  | { t: 'cup'; rounds: number }
  /** The tab is hidden or the player stepped away: the server stops waiting for input from them. */
  | { t: 'away'; on: boolean }
  /** `seen`: the server tick the client was showing for other players when it sent this (for lag compensation). */
  | { t: 'input'; ins: WireInput[]; seen: number }
  /** `rtt`: the round trip this client measured last, ms, for the others to see. */
  | { t: 'ping'; c: number; rtt?: number };

/** Players in the room, in join order. */
export interface RosterEntry {
  id: string;
  name: string;
  ready: boolean;
  /** Connection lost or tab hidden, and the server is waiting for them. */
  away: boolean;
  /** Watching: joined while a round was on, plays from the next one. */
  spectator: boolean;
  /** The player who chooses the game. */
  host: boolean;
  /** Points in the cup going on (0 outside a cup). */
  pts: number;
  /** Bean colour, 0..7: the one asked for if it was free when they joined, else the first free one. */
  color: number;
}

/** A room in the public list. */
export interface PublicRoomInfo {
  code: string;
  game: GameId;
  players: number;
  max: number;
  inRound: boolean;
  host: string;
}

export const BEAN_COLOR_COUNT = 8;
/** The highest round trip shown to others, ms. */
export const PING_SHOWN_MAX = 2000;
/** How a player has done in this room: [id, rounds won, rounds played, wins in a row, round trip in ms (0: not known yet)]. */
export type WirePerson = [string, number, number, number, number];
/** The lengths a cup can have (0 is none). */
export const CUP_ROUNDS: readonly number[] = [0, 3, 5];

/**
 * A body on the wire. Positions and velocities are rounded to the millimetre.
 * Layout: [id, x, y, z, vx, vy, vz, facing, flags, shoveCooldown, score, power, powerLeft, dashCooldown] with flags bit 0 = alive, bit 1 = grounded, bit 2 = holds the bomb,
 * bit 3 = plays in a team, bit 4 = which one.
 */
export type WireBody = [string, number, number, number, number, number, number, number, number, number, number, number, number, number];

export type ServerMessage =
  | { t: 'welcome'; v: number; id: string; tickHz: number; tick: number; resume: string; resumed: boolean }
  | {
      t: 'snap';
      tick: number;
      phase: Phase;
      /** The game this room plays (the next round's, while in the lobby). */
      game: GameId;
      /** Ticks since the round started (0 when there is none). */
      rt: number;
      /** Stars on the floor, flat pairs x, z. */
      stars: number[];
      /** Power-ups on the floor, flat triples kind, x, z. */
      items: number[];
      /** The event going on: [kind, ticks left, wind direction]; kind 0 is none. */
      rev: number[];
      /** The bomb game: ticks until the bomb goes off, 0 while there is none (who holds it is in the body's flags). */
      bomb: number;
      /** The football game: the ball as [x, z, vx, vz, who touched it last (place in `bodies`, -1 nobody)]; empty in every other game. */
      ball: number[];
      /** The football game: goals of team 0 and team 1; empty in every other game. */
      goals: number[];
      /** The cup: [rounds played, rounds in all]; the second is 0 when there is no cup. */
      cup: number[];
      /** The map of the round: [layout, floor] as positions in LAYOUTS and FLOORS (0, 0 when there is no round). */
      map: number[];
      /** Ticks left in the countdown or the results screen, else 0. */
      left: number;
      /** The last input of yours the server has used. */
      ack: number;
      roster: RosterEntry[];
      bodies: WireBody[];
      /** Flat pairs, one per tile in the arena's order: state (0 solid, 1 shaking, 2 gone) plus 3 times the tile kind plus 9 times (owner + 1), then timer (shaking) or dwell (solid). */
      tiles: number[];
      /** What happened since the previous snapshot. */
      ev: RoundEvent[];
      /** Present once a round is over. */
      place?: Placement[];
    }
  /** Everybody's record in this room. Sent on joining and when it changes, at most once a second. */
  | { t: 'people'; list: WirePerson[] }
  | { t: 'pong'; c: number; tick: number }
  | { t: 'error'; code: ErrorCode; msg: string };

export type ErrorCode = 'version' | 'bad-message' | 'rate-limit' | 'full';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The name with control characters and surrounding space removed, cut to NAME_MAX; empty becomes ''. */
export function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX);
}

/**
 * Parses and checks one raw client message. Returns null for anything the server should refuse: too long, not JSON,
 * wrong shape, numbers out of range. Move values are clamped into -1..1 here so nothing downstream sees a wild value.
 */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_CLIENT_MESSAGE_CHARS) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m)) return null;
  switch (m.t) {
    case 'hello': {
      if (!isNum(m.v) || typeof m.name !== 'string') return null;
      if (m.resume !== undefined && (typeof m.resume !== 'string' || m.resume.length > 64)) return null;
      if (m.color !== undefined && !(isNum(m.color) && Number.isInteger(m.color) && m.color >= 0 && m.color < BEAN_COLOR_COUNT)) return null;
      if (m.pub !== undefined && typeof m.pub !== 'boolean') return null;
      return { t: 'hello', v: m.v, name: cleanName(m.name), ...(m.resume !== undefined ? { resume: m.resume } : {}), ...(m.color !== undefined ? { color: m.color as number } : {}), ...(m.pub !== undefined ? { pub: m.pub } : {}) };
    }
    case 'pick':
      return typeof m.game === 'string' && (GAME_IDS as readonly string[]).includes(m.game) ? { t: 'pick', game: m.game as GameId } : null;
    case 'cup':
      return isNum(m.rounds) && CUP_ROUNDS.includes(m.rounds) ? { t: 'cup', rounds: m.rounds } : null;
    case 'ready':
    case 'away':
      return typeof m.on === 'boolean' ? { t: m.t, on: m.on } : null;
    case 'ping':
      if (!isNum(m.c)) return null;
      return { t: 'ping', c: m.c, ...(isNum(m.rtt) ? { rtt: Math.max(0, Math.min(PING_SHOWN_MAX, Math.round(m.rtt))) } : {}) };
    case 'input': {
      if (!Array.isArray(m.ins) || m.ins.length === 0 || m.ins.length > MAX_INPUTS_PER_MESSAGE || !isNum(m.seen)) return null;
      const ins: WireInput[] = [];
      for (const i of m.ins) {
        if (!isObj(i) || !isNum(i.seq) || !Number.isInteger(i.seq) || i.seq < 0 || !isNum(i.mx) || !isNum(i.mz)) return null;
        ins.push({ seq: i.seq, mx: Math.max(-1, Math.min(1, i.mx)), mz: Math.max(-1, Math.min(1, i.mz)), shove: i.shove === true, dash: i.dash === true });
      }
      return { t: 'input', ins, seen: Math.floor(m.seen) };
    }
    default:
      return null;
  }
}

/** Parses one raw server message, or null when it is malformed. Checks the shape, not the meaning. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string') return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m)) return null;
  switch (m.t) {
    case 'welcome':
      if (!isNum(m.v) || typeof m.id !== 'string' || !isNum(m.tickHz) || !isNum(m.tick) || typeof m.resume !== 'string' || typeof m.resumed !== 'boolean') return null;
      return m as unknown as ServerMessage;
    case 'snap': {
      if (!isNum(m.tick) || typeof m.phase !== 'string' || !PHASES.includes(m.phase) || !isNum(m.left) || !isNum(m.ack)) return null;
      if (!Array.isArray(m.roster) || !Array.isArray(m.bodies) || !Array.isArray(m.tiles) || !Array.isArray(m.ev)) return null;
      if (typeof m.game !== 'string' || !(GAME_IDS as readonly string[]).includes(m.game) || !isNum(m.rt) || !Array.isArray(m.stars) || m.stars.length % 2 !== 0 || !m.stars.every(isNum)) return null;
      if (!isNum(m.bomb)) return null;
      if (!Array.isArray(m.ball) || (m.ball.length !== 0 && m.ball.length !== 5) || !m.ball.every(isNum)) return null;
      if (!Array.isArray(m.goals) || (m.goals.length !== 0 && m.goals.length !== 2) || !m.goals.every(isNum)) return null;
      if (!Array.isArray(m.rev) || m.rev.length !== 3 || !m.rev.every(isNum)) return null;
      if (!Array.isArray(m.cup) || m.cup.length !== 2 || !m.cup.every(isNum)) return null;
      if (!Array.isArray(m.map) || m.map.length !== 2 || !m.map.every(isNum)) return null;
      if (!Array.isArray(m.items) || m.items.length % 3 !== 0 || !m.items.every(isNum)) return null;
      for (const b of m.bodies) if (!Array.isArray(b) || b.length !== 14 || typeof b[0] !== 'string' || !b.slice(1).every(isNum)) return null;
      if (!m.tiles.every(isNum)) return null;
      for (const r of m.roster) if (!isObj(r) || typeof r.id !== 'string' || typeof r.name !== 'string') return null;
      return m as unknown as ServerMessage;
    }
    case 'people':
      if (!Array.isArray(m.list)) return null;
      for (const p of m.list) if (!Array.isArray(p) || p.length !== 5 || typeof p[0] !== 'string' || !p.slice(1).every(isNum)) return null;
      return m as unknown as ServerMessage;
    case 'pong':
      return isNum(m.c) && isNum(m.tick) ? (m as unknown as ServerMessage) : null;
    case 'error':
      return typeof m.code === 'string' && typeof m.msg === 'string' ? (m as unknown as ServerMessage) : null;
    default:
      return null;
  }
}

/** Rounds to the millimetre, the precision the wire carries. */
export const mm = (v: number): number => Math.round(v * 1000) / 1000;
