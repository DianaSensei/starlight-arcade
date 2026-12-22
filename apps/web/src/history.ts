import { GAME_IDS, type GameId } from '@starlight/party-sim';
import { gameInfo } from './games';
import type { Playable, ResultsState } from './playable';
import type { StorageLike } from './store';

/** The rounds played on this machine: kept in localStorage, the newest first, the oldest dropped. */

export type Company = 'friends' | 'bots';
export type HistoryFilter = 'all' | Company;

export interface MatchPlayer {
  name: string;
  color: number;
  team: number;
  place: number;
  value: string;
  note: string;
  me: boolean;
}

export interface MatchRecord {
  /** ms since epoch, when the round ended. */
  at: number;
  game: GameId;
  company: Company;
  place: number;
  won: boolean;
  /** The headline of its results: "Hạng 2/6", "Đội bạn thắng!". */
  title: string;
  /** This player's points, in the games won by points. */
  score: number | null;
  value: string;
  seconds: number | null;
  /** Falls caused and suffered, or null when the round was not seen whole. */
  kos: number | null;
  falls: number | null;
  players: MatchPlayer[];
  awards: { title: string; name: string; note: string }[];
  /** "Vòng 2/3" of a cup, or ''. */
  cup: string;
}

/** Running totals, which outlive the rounds that are dropped. */
export interface Totals {
  rounds: number;
  wins: number;
  streak: number;
  bestStreak: number;
  games: Partial<Record<GameId, { rounds: number; wins: number; best: number }>>;
}

const KEY = 'party.history.v1';
export const HISTORY_MAX = 100;

interface Saved {
  rounds: MatchRecord[];
  totals: Record<HistoryFilter, Totals>;
}

const noTotals = (): Totals => ({ rounds: 0, wins: 0, streak: 0, bestStreak: 0, games: {} });
const nothing = (): Saved => ({ rounds: [], totals: { all: noTotals(), friends: noTotals(), bots: noTotals() } });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const countOrNull = (x: unknown): number | null => (isCount(x) ? x : null);
const text = (x: unknown): string => (typeof x === 'string' ? x.slice(0, 80) : '');
const isGame = (x: unknown): x is GameId => (GAME_IDS as readonly unknown[]).includes(x);

function readPlayer(x: unknown): MatchPlayer | null {
  if (!isObj(x) || typeof x.name !== 'string' || !isCount(x.place)) return null;
  return { name: text(x.name), color: isCount(x.color) ? x.color % 8 : 0, team: x.team === 0 || x.team === 1 ? x.team : -1, place: x.place, value: text(x.value), note: text(x.note), me: x.me === true };
}

/** One saved round, or null when it cannot be read. */
function readRecord(x: unknown): MatchRecord | null {
  if (!isObj(x) || !isCount(x.at) || !isGame(x.game) || !isCount(x.place) || !Array.isArray(x.players)) return null;
  const players = x.players.map(readPlayer).filter((p): p is MatchPlayer => p !== null);
  if (players.length === 0) return null;
  const awards = (Array.isArray(x.awards) ? x.awards : []).filter(isObj).map((a) => ({ title: text(a.title), name: text(a.name), note: text(a.note) }));
  return {
    at: x.at, game: x.game, company: x.company === 'bots' ? 'bots' : 'friends', place: x.place, won: x.won === true, title: text(x.title), score: countOrNull(x.score), value: text(x.value),
    seconds: countOrNull(x.seconds), kos: countOrNull(x.kos), falls: countOrNull(x.falls), players, awards, cup: text(x.cup),
  };
}

function readTotals(x: unknown): Totals {
  const t = noTotals();
  if (!isObj(x)) return t;
  for (const k of ['rounds', 'wins', 'streak', 'bestStreak'] as const) t[k] = countOrNull(x[k]) ?? 0;
  const games = isObj(x.games) ? x.games : {};
  for (const id of GAME_IDS) {
    const g = games[id];
    if (isObj(g)) t.games[id] = { rounds: countOrNull(g.rounds) ?? 0, wins: countOrNull(g.wins) ?? 0, best: countOrNull(g.best) ?? 0 };
  }
  return t;
}

function addTo(t: Totals, r: MatchRecord): void {
  const g = (t.games[r.game] ??= { rounds: 0, wins: 0, best: 0 });
  g.best = Math.max(g.best, r.score ?? 0);
  t.rounds++;
  g.rounds++;
  // A round alone has no winner: it neither adds to a streak nor ends it.
  if (r.players.length < 2) return;
  if (r.won) {
    t.wins++;
    g.wins++;
    t.streak++;
    t.bestStreak = Math.max(t.bestStreak, t.streak);
  } else t.streak = 0;
}

export class History {
  private data: Saved = nothing();
  /** False when this browser refuses to keep anything. */
  readonly works: boolean;

  constructor(private readonly storage: StorageLike | null) {
    let works = storage !== null;
    try {
      const raw = storage?.getItem(KEY);
      if (raw) this.data = this.read(raw);
      storage?.setItem(KEY, raw ?? JSON.stringify(this.data));
    } catch {
      works = false;
    }
    this.works = works;
  }

  private read(raw: string): Saved {
    let x: unknown = null;
    try {
      x = JSON.parse(raw);
    } catch {
      return nothing();
    }
    if (!isObj(x)) return nothing();
    const rounds = (Array.isArray(x.rounds) ? x.rounds : []).slice(0, HISTORY_MAX).map(readRecord).filter((r): r is MatchRecord => r !== null);
    const t = isObj(x.totals) ? x.totals : {};
    return { rounds, totals: { all: readTotals(t.all), friends: readTotals(t.friends), bots: readTotals(t.bots) } };
  }

  list(filter: HistoryFilter = 'all'): readonly MatchRecord[] {
    return filter === 'all' ? this.data.rounds : this.data.rounds.filter((r) => r.company === filter);
  }

  totals(filter: HistoryFilter = 'all'): Totals {
    return this.data.totals[filter];
  }

  /** Keeps a round. Says whether it beat this player's best score in that game (never for a first round). */
  add(r: MatchRecord): { best: boolean } {
    const before = this.data.totals.all.games[r.game]?.best ?? 0;
    this.data.rounds.unshift(r);
    this.data.rounds.length = Math.min(this.data.rounds.length, HISTORY_MAX);
    addTo(this.data.totals.all, r);
    addTo(this.data.totals[r.company], r);
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Blocked or full: the round is still listed until the page closes.
    }
    return { best: before > 0 && r.score !== null && r.score > before };
  }
}

/** The line to keep of a round that just ended, or null for somebody who only watched. */
export function recordOf(s: ResultsState, company: Company, at: number): MatchRecord | null {
  const mine = s.rows.find((r) => r.mine);
  if (!mine) return null;
  return {
    at,
    game: s.game,
    company,
    place: mine.place,
    won: s.won,
    title: s.title,
    score: gameInfo(s.game).byScore ? mine.score : null,
    value: mine.value,
    seconds: s.seconds === null ? null : Math.round(s.seconds),
    kos: s.mine?.kos ?? null,
    falls: s.mine?.falls ?? null,
    players: s.rows.map((r) => ({ name: r.name, color: r.color, team: r.team, place: r.place, value: r.value, note: r.note, me: r.mine })),
    awards: s.awards.map((a) => ({ title: a.title, name: a.who.name, note: a.note })),
    cup: s.cup ? `Vòng ${s.cup.done}/${s.cup.total}` : '',
  };
}

/** Which game this player wins most often, once there is something to go by. */
export function bestGame(t: Totals): GameId | null {
  let best: GameId | null = null;
  let rate = 0;
  for (const id of GAME_IDS) {
    const g = t.games[id];
    if (!g || g.rounds < 3 || g.wins / g.rounds <= rate) continue;
    rate = g.wins / g.rounds;
    best = id;
  }
  return best;
}

/** Puts every finished round this player took part in into the history, once. Look at the game with it every frame. */
export class RoundKeeper {
  private running = false;
  /** What to say about the round just kept ("Kỷ lục mới…"), or ''. */
  note = '';

  constructor(
    private readonly history: History,
    private readonly company: Company,
    private readonly now: () => number,
  ) {}

  /** True on the frame a round has just been kept. */
  watch(game: Playable): boolean {
    if (game.screen === 'countdown' || game.screen === 'playing') {
      this.running = true;
      this.note = '';
      return false;
    }
    if (game.screen !== 'results' || !this.running) return false;
    this.running = false;
    const r = recordOf(game.results(), this.company, this.now());
    if (!r) return false;
    if (this.history.add(r).best) this.note = `Kỷ lục mới của bạn: ${r.value}`;
    return true;
  }
}
