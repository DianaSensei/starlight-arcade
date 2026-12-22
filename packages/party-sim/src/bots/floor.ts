import { tileIndexAt } from '../arena';
import { DT, MAX_SPEED } from '../constants';
import { moveBody, standingOn, tileKindUnder, windOf } from '../round';
import type { Body, Input, Round } from '../types';

/** Whether a straight run from (x0, z0) to (x1, z1) stays on floor that is still there when the bot arrives. */
export function lineSafe(round: Round, x0: number, z0: number, x1: number, z1: number): boolean {
  const len = Math.hypot(x1 - x0, z1 - z0);
  // The tile we start on is not judged: leaving it is the only thing to do about it.
  const home = tileIndexAt(x0, z0);
  const steps = Math.max(1, Math.ceil(len / 0.4));
  for (let s = 1; s <= steps; s++) {
    const f = s / steps;
    const k = tileIndexAt(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f);
    if (k < 0) return false;
    if (k === home) continue;
    const t = round.tiles[k];
    if (t.state === 'gone') return false;
    // A shaking tile is fine only if we are across before it drops (with a little margin).
    if (t.state === 'shaking' && t.timer * DT < (len * f) / MAX_SPEED + 0.12) return false;
  }
  return true;
}

/** Room a dash needs, m: the burst itself and stopping after it. */
export const DASH_ROOM = 5;

/** Ticks a person needs to notice an edge coming. */
const NOTICE_TICKS = 3;
const STOP_TICKS = 30;

/** Whether keeping these keys a moment longer and then braking hard still ends on the floor. Runs the real motion ahead, so ice, pads and wind count. */
function canStop(round: Round, me: Body, input: Input): boolean {
  const b: Body = { ...me };
  const wind = windOf(round);
  for (let t = 0; t < NOTICE_TICKS + STOP_TICKS; t++) {
    const v = Math.hypot(b.vx, b.vz);
    if (t >= NOTICE_TICKS && v < 0.6) return true;
    const keys = t < NOTICE_TICKS ? input : { mx: -b.vx / v, mz: -b.vz / v, shove: false, dash: false };
    moveBody(b, keys, wind, tileKindUnder(round.tiles, b));
    const k = standingOn(round.tiles, b);
    if (k < 0) return false;
    if (round.tiles[k].state === 'shaking' && round.tiles[k].timer <= t) return false;
  }
  return true;
}

/** The keys to press instead when these would carry `me` over an edge: against its own motion. Null when they are fine. */
export function brake(round: Round, me: Body, input: Input): Input | null {
  if (canStop(round, me, input)) return null;
  const v = Math.hypot(me.vx, me.vz);
  if (v < 0.3) return { mx: 0, mz: 0, shove: input.shove, dash: false };
  return { mx: -me.vx / v, mz: -me.vz / v, shove: input.shove, dash: false };
}

/** How exposed a spot is, 0 (floor all around) to about 5 (on a spike): a bump there puts you over the edge. */
export function exposure(round: Round, x: number, z: number): number {
  let out = 0;
  for (let k = 0; k < 8; k++) {
    const a = (Math.PI * k) / 4;
    for (const [d, w] of [[0.8, 0.4], [1.7, 0.25]]) {
      const t = tileIndexAt(x + Math.sin(a) * d, z + Math.cos(a) * d);
      if (t < 0 || round.tiles[t].state !== 'solid') out += w;
    }
  }
  return out;
}

const HEADINGS = 16;

/**
 * The best way to run for a moment: `score` rates the place each of 16 headings (and standing still) leads to, `hop`
 * metres on; headings over a hole are left out. Null when standing still is best, or nothing is safe.
 */
export function bestHeading(round: Round, me: Body, hop: number, score: (x: number, z: number) => number): { mx: number; mz: number } | null {
  let best: { mx: number; mz: number } | null = null;
  let bestScore = score(me.x, me.z);
  for (let k = 0; k < HEADINGS; k++) {
    const a = (Math.PI * 2 * k) / HEADINGS;
    const mx = Math.sin(a);
    const mz = Math.cos(a);
    const x = me.x + mx * hop;
    const z = me.z + mz * hop;
    if (!lineSafe(round, me.x, me.z, x, z)) continue;
    const s = score(x, z);
    if (s > bestScore) {
      bestScore = s;
      best = { mx, mz };
    }
  }
  return best;
}

/** Keys that run from `me` toward (x, z), or no keys when it is already there. */
export function toward(me: Body, x: number, z: number): Input {
  const dx = x - me.x;
  const dz = z - me.z;
  const d = Math.hypot(dx, dz);
  return d < 0.3 ? { mx: 0, mz: 0, shove: false, dash: false } : { mx: dx / d, mz: dz / d, shove: false, dash: false };
}
