import { tileIndex, tileIndexAt } from '../arena';
import { BOMB_BLAST_RADIUS, BOMB_BLAST_SPEED, BOMB_FIRST_TICKS, BOMB_FUSE_MIN_TICKS, BOMB_FUSE_STEP_TICKS, BOMB_FUSE_TICKS, BOMB_GAP_TICKS, BOMB_LOCK_TICKS, BOMB_ROUND_LIMIT_TICKS, BOMB_SHOVE_FACTOR } from '../constants';
import { lastOneStanding, random, rankBySurvival, startShake } from '../ops';
import { EVENT_WIND, POWER_SHIELD, type Body, type Round, type RoundEvent } from '../types';
import type { GameRules, TickContext } from './types';

/** The body holding the bomb, or undefined. */
export const bombHolder = (r: Pick<Round, 'bodies'>): Body | undefined => r.bodies.find((b) => b.carry);

/** How long the fuse of the `n`-th bomb (from 0) burns, ticks. */
export const fuseTicks = (n: number): number => Math.max(BOMB_FUSE_MIN_TICKS, BOMB_FUSE_TICKS - n * BOMB_FUSE_STEP_TICKS);

/** The holder's shove hands the bomb to the nearest body it hit (a shield is not a hit, so it keeps the bomb away). */
function passBomb(r: Round, ctx: TickContext): void {
  const from = bombHolder(r);
  if (!from) return;
  if (r.bomb.lock > 0) {
    r.bomb.lock--;
    return;
  }
  const shove = ctx.events.find((e) => e.t === 'shove' && e.id === from.id);
  if (!shove || shove.t !== 'shove') return;
  let to: Body | null = null;
  let best = Infinity;
  for (const b of r.bodies) {
    if (!shove.hit.includes(b.id)) continue;
    const d = Math.hypot(b.x - from.x, b.z - from.z);
    if (d < best) {
      best = d;
      to = b;
    }
  }
  if (!to) return;
  from.carry = false;
  to.carry = true;
  r.bomb.lock = BOMB_LOCK_TICKS;
  ctx.events.push({ t: 'bombPass', from: from.id, id: to.id });
}

/** The holder is out, the floor around goes, and whoever stood close is thrown clear (or off the edge). */
function explode(r: Round, holder: Body, events: RoundEvent[]): void {
  holder.carry = false;
  holder.alive = false;
  holder.grounded = false;
  holder.outTick = r.tick;
  events.push({ t: 'boom', id: holder.id, x: holder.x, z: holder.z }, { t: 'out', id: holder.id });
  const home = tileIndexAt(holder.x, holder.z);
  if (home >= 0) {
    const { i, j } = r.tiles[home];
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = tileIndex(i + di, j + dj);
      // Gone on the next tick, by the same way every tile goes (what lies on it goes too).
      if (k >= 0 && r.tiles[k].state !== 'gone') startShake(r, k, events, 1);
    }
  }
  for (const b of r.bodies) {
    if (!b.alive || !b.grounded || b.power === POWER_SHIELD) continue;
    const dx = b.x - holder.x;
    const dz = b.z - holder.z;
    const d = Math.hypot(dx, dz);
    if (d >= BOMB_BLAST_RADIUS) continue;
    const v = BOMB_BLAST_SPEED * (1 - (0.5 * d) / BOMB_BLAST_RADIUS);
    b.vx += (d > 1e-6 ? dx / d : 1) * v;
    b.vz += (d > 1e-6 ? dz / d : 0) * v;
  }
}

/** The fuse burns, the bomb goes off, and after a pause someone gets the next one. */
function bombRules(r: Round, ctx: TickContext): void {
  const holder = bombHolder(r);
  if (holder && holder.alive) {
    if (--r.bomb.fuse > 0) return;
    explode(r, holder, ctx.events);
    r.bomb.wait = BOMB_GAP_TICKS;
    return;
  }
  if (holder) {
    // It went over the edge with its holder.
    holder.carry = false;
    r.bomb.fuse = 0;
    r.bomb.wait = BOMB_GAP_TICKS;
  }
  if (--r.bomb.wait > 0) return;
  const able = r.bodies.filter((b) => b.alive && b.grounded);
  if (able.length === 0) return;
  const next = able[Math.floor(random(r) * able.length)];
  next.carry = true;
  r.bomb.fuse = fuseTicks(r.bomb.count++);
  r.bomb.lock = BOMB_LOCK_TICKS;
  ctx.events.push({ t: 'bombNew', id: next.id });
}

/** "Bom nóng": shove the bomb on to someone else before it goes off. Last one standing wins. */
export const bomb: GameRules = {
  events: [EVENT_WIND],
  limitTicks: BOMB_ROUND_LIMIT_TICKS,
  shoveFactor: BOMB_SHOVE_FACTOR,
  setup(r) {
    r.bomb.wait = BOMB_FIRST_TICKS;
  },
  beforeMove: passBomb,
  play: bombRules,
  over: lastOneStanding,
  rank: rankBySurvival,
};
