import { tileCenterX, tileCenterZ, tileIndex, tileIndexAt } from './arena';
import { SPAWN_RADIUS, TILE_SHAKE_TICKS } from './constants';
import { nextRandom } from './rng';
import type { Body, Placement, Round, RoundEvent, Tile } from './types';

/** What the rules of every game are built from: the round's own dice, the floor, spawning, ranking. */

/** The next number in 0..1 from the round's own generator: the only dice the rules may roll. */
export function random(r: Round): number {
  const { state, value } = nextRandom(r.rngState);
  r.rngState = state;
  return value;
}

/** Number of bodies still in the round. */
export function aliveCount(r: Round): number {
  let n = 0;
  for (const b of r.bodies) if (b.alive) n++;
  return n;
}

/** Where the body at angle `a` on the spawn ring starts: the ring spot itself, or the middle of the nearest tile when there is a hole there. */
export function spawnPoint(tiles: readonly Tile[], a: number): [number, number] {
  const x = SPAWN_RADIUS * Math.sin(a);
  const z = SPAWN_RADIUS * Math.cos(a);
  const own = tileIndexAt(x, z);
  if (own >= 0 && tiles[own].state !== 'gone') return [x, z];
  let best: [number, number] = [x, z];
  let bestD = Infinity;
  for (const t of tiles) {
    if (t.state === 'gone') continue;
    const cx = tileCenterX(t.i);
    const cz = tileCenterZ(t.j);
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = [cx, cz];
    }
  }
  return best;
}

/** Back on the ring spot this body started on, standing still. */
export function respawn(r: Round, b: Body): void {
  const k = r.bodies.indexOf(b);
  [b.x, b.z] = spawnPoint(r.tiles, (Math.PI * 2 * k) / r.startCount);
  b.y = 0;
  b.vx = b.vy = b.vz = 0;
  b.facing = Math.atan2(-b.x, -b.z);
  b.grounded = true;
}

/** Tile `k` starts to shake and falls `ticks` later. */
export function startShake(r: Round, k: number, events: RoundEvent[], ticks = TILE_SHAKE_TICKS): void {
  const t = r.tiles[k];
  t.state = 'shaking';
  t.timer = ticks;
  events.push({ t: 'tileShake', i: t.i, j: t.j });
}

/** A solid tile with an open side (outside the arena or already fallen) is an edge. */
export function isEdge(r: Round, k: number): boolean {
  const { i, j } = r.tiles[k];
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const o = tileIndex(i + di, j + dj);
    if (o < 0 || r.tiles[o].state === 'gone') return true;
  }
  return false;
}

export function forceCollapse(r: Round, events: RoundEvent[]): void {
  const solid: number[] = [];
  for (let k = 0; k < r.tiles.length; k++) if (r.tiles[k].state === 'solid') solid.push(k);
  if (solid.length === 0) return;
  const edge = solid.filter((k) => isEdge(r, k));
  const pool = edge.length > 0 ? edge : solid;
  startShake(r, pool[Math.floor(random(r) * pool.length)], events);
}

/** Two left out of three or more: the floor starts going at once, so the ones already out do not wait long for the end. */
export function finalDuel(r: Round): boolean {
  return r.startCount > 2 && aliveCount(r) <= 2;
}

/** Ranked by how long each body lasted: still standing first, then the last to go out. The same tick shares a place. */
export function rankBySurvival(r: Round): Placement[] {
  const key = (b: Body) => (b.alive ? Number.POSITIVE_INFINITY : b.outTick);
  return ranked(r, key);
}

/** Ranked by score, most first; the same score shares a place. */
export function rankByScore(r: Round): Placement[] {
  return ranked(r, (b) => b.score);
}

/** Places from a value per body, highest first. */
export function ranked(r: Round, key: (b: Body) => number): Placement[] {
  return r.bodies.map((b): Placement => ({ id: b.id, place: 1 + r.bodies.filter((o) => key(o) > key(b)).length })).sort((a, b) => a.place - b.place);
}

/** A survival game is over when one is left (or nobody, for a round played alone). */
export function lastOneStanding(r: Round): boolean {
  const alive = aliveCount(r);
  return r.startCount > 1 ? alive <= 1 : alive === 0;
}
