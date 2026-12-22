import { BOMB_SPEED_FACTOR, ICE_ACCEL_FACTOR, ICE_FRICTION_FACTOR, ACCEL, DASH_COOLDOWN_TICKS, DASH_SPEED, DT, FACE_MIN_SPEED, FRICTION, MAX_SPEED, SPEED_POWER_FACTOR, TURN_RATE } from './constants';
import { POWER_SPEED, TILE_ICE, type Body, type Input } from './types';

/** Makes an untrusted input safe: finite numbers, move length at most 1, shove a real boolean. */
export function sanitizeInput(raw: Partial<Input> | undefined): Input {
  const fin = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  let mx = fin(raw?.mx);
  let mz = fin(raw?.mz);
  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }
  return { mx, mz, shove: raw?.shove === true, dash: raw?.dash === true };
}

/** An angle brought into -PI..PI. */
export function wrapAngle(a: number): number {
  const TAU = Math.PI * 2;
  const w = (((a + Math.PI) % TAU) + TAU) % TAU;
  return w - Math.PI;
}

/** Turns `facing` toward `target`, at most `TURN_RATE` per second. */
export function turnToward(facing: number, target: number): number {
  const d = wrapAngle(target - facing);
  const step = TURN_RATE * DT;
  return wrapAngle(facing + Math.max(-step, Math.min(step, d)));
}

/** The 8 wind directions, 45° apart (index = Round.event.dir). */
export const WIND_DIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.7071, 0.7071],
  [1, 0],
  [0.7071, -0.7071],
  [0, -1],
  [-0.7071, -0.7071],
  [-1, 0],
  [-0.7071, 0.7071],
];

/**
 * A dash, if one is wanted and allowed: the velocity jumps to DASH_SPEED the way the move keys point (else the way the
 * body faces) and the cooldown starts. Returns whether it happened. Counts the cooldown down either way.
 */
export function tryDash(b: Body, input: Input): boolean {
  if (b.dashCooldown > 0) b.dashCooldown--;
  if (!input.dash || b.dashCooldown > 0) return false;
  const aim = input.mx !== 0 || input.mz !== 0 ? Math.atan2(input.mx, input.mz) : b.facing;
  b.vx = Math.sin(aim) * DASH_SPEED;
  b.vz = Math.cos(aim) * DASH_SPEED;
  b.facing = aim;
  b.dashCooldown = DASH_COOLDOWN_TICKS;
  return true;
}

/**
 * One tick of control for a body standing on the floor: the velocity moves toward `input * MAX_SPEED`, by ACCEL while a
 * key is held and by FRICTION while not. A speed above the top (after a shove) wears off the same way.
 * Changes vx, vz and facing only; position and everything else is the round's job.
 */
export function steerBody(b: Body, input: Input, kind = 0): void {
  const top = MAX_SPEED * (b.power === POWER_SPEED ? SPEED_POWER_FACTOR : 1) * (b.carry ? BOMB_SPEED_FACTOR : 1);
  const tx = input.mx * top;
  const tz = input.mz * top;
  const dx = tx - b.vx;
  const dz = tz - b.vz;
  const dist = Math.hypot(dx, dz);
  const held = input.mx !== 0 || input.mz !== 0;
  const slip = kind === TILE_ICE ? (held ? ICE_ACCEL_FACTOR : ICE_FRICTION_FACTOR) : 1;
  const step = (held ? ACCEL : FRICTION) * slip * DT;
  if (dist <= step) {
    b.vx = tx;
    b.vz = tz;
  } else {
    b.vx += (dx / dist) * step;
    b.vz += (dz / dist) * step;
  }
  if (Math.hypot(b.vx, b.vz) > FACE_MIN_SPEED) b.facing = turnToward(b.facing, Math.atan2(b.vx, b.vz));
}
