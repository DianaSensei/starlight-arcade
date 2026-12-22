import { wrapAngle } from './body';
import { BALL_DRAG, BALL_FRICTION, BALL_MAX_SPEED, BALL_RADIUS, BALL_TOUCH_BOUNCE, BALL_WALL_BOUNCE, BODY_RADIUS, DT, GOAL_HALF, KICK_MIGHTY_FACTOR, KICK_RANGE, KICK_SPEED, NET_X, PITCH_HALF, SHOVE_HALF_ANGLE, WIND_SPEED } from './constants';
import { POWER_MIGHTY, type Ball, type Body, type Input } from './types';

/**
 * How the football moves. Pure functions of the ball and one body at a time: the server runs them for everybody, a
 * client runs the same ones for its own player, so a kick answers at once and lands where the server will say.
 */

/** One tick of rolling: slower with time, off the boards, into the nets. `wind` drifts it a little, as it does bodies. */
export function rollBall(ball: Ball, wind?: { x: number; z: number }): void {
  const v = Math.hypot(ball.vx, ball.vz);
  const slower = Math.max(0, v - (BALL_FRICTION + BALL_DRAG * v) * DT);
  const k = v > 1e-9 ? Math.min(slower, BALL_MAX_SPEED) / v : 0;
  ball.vx *= k;
  ball.vz *= k;
  ball.x += ball.vx * DT + (wind ? wind.x * WIND_SPEED * 0.4 * DT : 0);
  ball.z += ball.vz * DT + (wind ? wind.z * WIND_SPEED * 0.4 * DT : 0);
  confine(ball);
}

/** Keeps the ball inside the boards and the nets, bouncing it off whatever it went through. */
function confine(ball: Ball): void {
  const line = PITCH_HALF - BALL_RADIUS;
  const mouth = GOAL_HALF - BALL_RADIUS;
  const past = Math.abs(ball.x) - line;
  if (past > 0) {
    const side = Math.sign(ball.x);
    const wide = Math.abs(ball.z) - mouth;
    if (wide > past) {
      // Wide of the goal: the boards.
      ball.x = side * line;
      if (ball.vx * side > 0) ball.vx = -ball.vx * BALL_WALL_BOUNCE;
    } else {
      // Between the posts (or just off one): the side nets keep it in, the back net stops it.
      if (wide > 0) {
        const s = Math.sign(ball.z);
        ball.z = s * mouth;
        if (ball.vz * s > 0) ball.vz = -ball.vz * BALL_WALL_BOUNCE;
      }
      const back = NET_X - BALL_RADIUS;
      if (Math.abs(ball.x) > back) {
        ball.x = side * back;
        if (ball.vx * side > 0) ball.vx = -ball.vx * 0.2;
        ball.vz *= 0.4;
      }
    }
  }
  if (Math.abs(ball.z) > line) {
    const s = Math.sign(ball.z);
    ball.z = s * line;
    if (ball.vz * s > 0) ball.vz = -ball.vz * BALL_WALL_BOUNCE;
  }
}

/** A body running into the ball (or the ball into it) pushes it away. The body does not feel it. Returns whether they touched. */
export function touchBall(ball: Ball, b: Pick<Body, 'x' | 'z' | 'vx' | 'vz' | 'facing'>): boolean {
  const dx = ball.x - b.x;
  const dz = ball.z - b.z;
  const d = Math.hypot(dx, dz);
  const min = BODY_RADIUS + BALL_RADIUS;
  if (d >= min) return false;
  const nx = d > 1e-6 ? dx / d : Math.sin(b.facing);
  const nz = d > 1e-6 ? dz / d : Math.cos(b.facing);
  ball.x = b.x + nx * min;
  ball.z = b.z + nz * min;
  const closing = (ball.vx - b.vx) * nx + (ball.vz - b.vz) * nz;
  if (closing < 0) {
    ball.vx -= (1 + BALL_TOUCH_BOUNCE) * closing * nx;
    ball.vz -= (1 + BALL_TOUCH_BOUNCE) * closing * nz;
  }
  confine(ball);
  return true;
}

/** The shove key next to the ball: it flies the way the keys point (else the way the body faces). Returns whether the ball was in reach. */
export function kickBall(ball: Ball, b: Pick<Body, 'x' | 'z' | 'facing' | 'power'>, input: Pick<Input, 'mx' | 'mz'>): boolean {
  const dx = ball.x - b.x;
  const dz = ball.z - b.z;
  const d = Math.hypot(dx, dz);
  if (d > KICK_RANGE) return false;
  const aim = input.mx !== 0 || input.mz !== 0 ? Math.atan2(input.mx, input.mz) : b.facing;
  if (d > 1e-6 && Math.abs(wrapAngle(Math.atan2(dx, dz) - aim)) > SHOVE_HALF_ANGLE) return false;
  // Mostly where you aim, a little where the ball already is: a kick from the side slices.
  let ux = Math.sin(aim) * 0.75 + (d > 1e-6 ? (dx / d) * 0.25 : 0);
  let uz = Math.cos(aim) * 0.75 + (d > 1e-6 ? (dz / d) * 0.25 : 0);
  const len = Math.hypot(ux, uz) || 1;
  ux /= len;
  uz /= len;
  const speed = KICK_SPEED * (b.power === POWER_MIGHTY ? KICK_MIGHTY_FACTOR : 1);
  ball.vx = ux * speed;
  ball.vz = uz * speed;
  return true;
}
