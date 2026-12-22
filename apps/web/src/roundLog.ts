import type { RoundEvent } from '@starlight/party-sim';

/**
 * What happened in a round, told from its events: the lines of the news feed, and the numbers and titles of the results.
 * Runs on the player's own machine; the rules know nothing of it.
 */

/** Seconds after a shove in which a fall is still that shove's doing. */
export const CREDIT_SEC = 3;
/** Most lines in the feed at once. */
export const FEED_MAX = 4;

export type FeedKind = 'shove' | 'ko' | 'fall' | 'bomb' | 'boom' | 'goal';

/** One line of the feed: `a` did it to `b` (either may be '' when there is nobody to name). */
export interface FeedItem {
  key: number;
  kind: FeedKind;
  a: string;
  b: string;
  /** Points the fall cost. */
  lost: number;
  /** The side a goal counts for, else -1. */
  team: number;
  /** Seconds into the round. */
  at: number;
}

/** One player's numbers of a round. */
export interface Tally {
  /** Shoves that hit somebody, and shoves taken. */
  hits: number;
  taken: number;
  /** Falls caused, and falls suffered. */
  kos: number;
  falls: number;
  stars: number;
  powers: number;
  dashes: number;
  /** Bombs handed on. */
  passes: number;
  goals: number;
  kicks: number;
  /** Seconds into the round when they were put out of it for good, or null. */
  outAt: number | null;
}

/** What the log needs to know of a body: who, and the points it holds. */
export interface LogBody {
  id: string;
  score: number;
}

const SHOW_SEC: Record<FeedKind, number> = { shove: 1.8, bomb: 2.6, ko: 4.5, fall: 3.6, boom: 4.5, goal: 4.5 };

const empty = (): Tally => ({ hits: 0, taken: 0, kos: 0, falls: 0, stars: 0, powers: 0, dashes: 0, passes: 0, goals: 0, kicks: 0, outAt: null });

export class RoundLog {
  private items: FeedItem[] = [];
  private tallies = new Map<string, Tally>();
  private blows = new Map<string, { by: string; at: number }>();
  private scores = new Map<string, number>();
  private nextKey = 1;
  /** Seconds into the round when this log began: later than a moment means the start was missed. */
  private startedAt: number | null = null;
  private lastAt = 0;

  /** A new round begins. */
  reset(): void {
    this.items = [];
    this.tallies.clear();
    this.blows.clear();
    this.scores.clear();
    this.startedAt = null;
    this.lastAt = 0;
  }

  /** Part of the round went by unseen (the link broke): its numbers cannot be trusted any more. */
  miss(): void {
    if (this.startedAt !== null) this.startedAt = Infinity;
  }

  /** Seconds the round has run, or null when its start was missed. */
  get seconds(): number | null {
    return this.complete ? this.lastAt : null;
  }

  /** Whether the whole round was seen, from its start. */
  get complete(): boolean {
    return this.startedAt !== null && this.startedAt < 2;
  }

  tally(id: string): Tally {
    let t = this.tallies.get(id);
    if (!t) this.tallies.set(id, (t = empty()));
    return t;
  }

  private push(at: number, kind: FeedKind, a: string, b: string, more: Partial<FeedItem> = {}): void {
    if (kind === 'shove') {
      // The same two at it again: the line stays and starts over, instead of filling the feed.
      const same = this.items.find((i) => i.kind === 'shove' && i.a === a && i.b === b);
      if (same) return void (same.at = at);
    }
    this.items.push({ key: this.nextKey++, kind, a, b, lost: 0, team: -1, at, ...more });
    // Full: a mere shove goes before anything that decided something.
    while (this.items.length > FEED_MAX) {
      const k = this.items.findIndex((i) => i.kind === 'shove');
      this.items.splice(k >= 0 ? k : 0, 1);
    }
  }

  /** `now`: seconds into the round. `bodies`: as they are after these events. */
  note(events: readonly RoundEvent[], now: number, bodies: readonly LogBody[]): void {
    this.startedAt ??= now;
    this.lastAt = Math.max(this.lastAt, now);
    let blown = '';
    for (const e of events) {
      if (e.t === 'shove') {
        for (const b of e.hit) {
          this.tally(e.id).hits++;
          this.tally(b).taken++;
          this.blows.set(b, { by: e.id, at: now });
          this.push(now, 'shove', e.id, b);
        }
      } else if (e.t === 'boom') {
        blown = e.id;
        this.tally(e.id).outAt = now;
        this.push(now, 'boom', '', e.id);
      } else if (e.t === 'out' || e.t === 'respawn') {
        if (e.id === blown) continue;
        const blow = this.blows.get(e.id);
        this.blows.delete(e.id);
        this.tally(e.id).falls++;
        if (e.t === 'out') this.tally(e.id).outAt = now;
        const lost = Math.max(0, (this.scores.get(e.id) ?? 0) - (bodies.find((b) => b.id === e.id)?.score ?? 0));
        // The shove that did it has its line already: this one says the same and more.
        if (blow && blow.by !== e.id && now - blow.at <= CREDIT_SEC) {
          this.tally(blow.by).kos++;
          this.items = this.items.filter((i) => !(i.kind === 'shove' && i.b === e.id));
          this.push(now, 'ko', blow.by, e.id, { lost });
        } else this.push(now, 'fall', '', e.id, { lost });
      } else if (e.t === 'star') this.tally(e.id).stars++;
      else if (e.t === 'pickup') this.tally(e.id).powers++;
      else if (e.t === 'dash') this.tally(e.id).dashes++;
      else if (e.t === 'kick') this.tally(e.id).kicks++;
      else if (e.t === 'bombPass') {
        this.tally(e.from).passes++;
        this.push(now, 'bomb', e.from, e.id);
      } else if (e.t === 'goal') {
        if (e.id) this.tally(e.id).goals++;
        this.push(now, 'goal', e.id, '', { team: e.team });
      }
    }
    for (const b of bodies) this.scores.set(b.id, b.score);
  }

  /** The lines still worth showing, oldest first. */
  feed(now: number): readonly FeedItem[] {
    return this.items.filter((i) => now >= i.at && now - i.at < SHOW_SEC[i.kind]);
  }
}

export type AwardId = 'ko' | 'stars' | 'bomb' | 'goal' | 'wind' | 'target' | 'steady';

export interface Award {
  id: AwardId;
  title: string;
  /** What for, e.g. "4 lần đẩy rơi". */
  note: string;
  player: string;
}

const AWARDS: readonly { id: AwardId; title: string; of: (t: Tally) => number; least: number; note: (n: number) => string }[] = [
  { id: 'goal', title: 'Vua phá lưới', of: (t) => t.goals, least: 1, note: (n) => `${n} bàn` },
  { id: 'ko', title: 'Đẩy khoẻ nhất', of: (t) => t.kos, least: 1, note: (n) => `${n} lần đẩy rơi` },
  { id: 'bomb', title: 'Vua truyền bom', of: (t) => t.passes, least: 2, note: (n) => `truyền ${n} lần` },
  { id: 'stars', title: 'Tay nhanh nhất', of: (t) => t.stars, least: 4, note: (n) => `nhặt ${n} sao` },
  { id: 'wind', title: 'Lao như gió', of: (t) => t.dashes, least: 6, note: (n) => `lao ${n} lần` },
  { id: 'target', title: 'Bia tập đẩy', of: (t) => t.taken, least: 6, note: (n) => `bị đẩy ${n} lần` },
];

/** Up to three titles for the round, each to one player; nobody gets a second one while others have none. */
export function awardsOf(log: RoundLog, ids: readonly string[]): Award[] {
  if (!log.complete || ids.length < 2) return [];
  const out: Award[] = [];
  for (const a of AWARDS) {
    const ranked = ids.map((id) => ({ id, n: a.of(log.tally(id)) })).filter((x) => x.n >= a.least).sort((x, y) => y.n - x.n);
    // A shared best is nobody's title.
    if (ranked.length === 0 || (ranked[1] && ranked[1].n === ranked[0].n)) continue;
    if (out.some((o) => o.player === ranked[0].id)) continue;
    out.push({ id: a.id, title: a.title, note: a.note(ranked[0].n), player: ranked[0].id });
    if (out.length === 3) break;
  }
  return out;
}

/** One short remark on how somebody's round went, for their line in the results. */
export function remark(t: Tally): string {
  if (t.kos > 0) return `${t.kos} lần đẩy rơi`;
  if (t.passes > 0) return `truyền bom ${t.passes} lần`;
  // Somebody who is out has fallen: that is no news.
  if (t.falls > 0 && t.outAt === null) return `rơi ${t.falls} lần`;
  if (t.hits > 0) return `đẩy trúng ${t.hits} lần`;
  return '';
}

