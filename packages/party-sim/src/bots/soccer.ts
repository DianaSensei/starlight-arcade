import { wrapAngle } from '../body';
import { GOAL_HALF, KICK_RANGE, PITCH_HALF, SHOVE_RANGE } from '../constants';
import type { Ball, Body, Input, Round } from '../types';
import { DASH_ROOM, lineSafe, toward } from './floor';

/** How far ahead of itself the ball is run to, s. */
const LEAD = 0.25;
/** A kick only pays when the ball lies within this of the way it should go, rad. */
const KICK_ANGLE = 0.8;

/** The football game for a bot: the nearest of the team goes for the ball, the next one waits for it, the last one guards. */
export function soccerThink(round: Round, me: Body, rand: () => number): Input {
  const ball = round.match?.ball;
  if (!ball) return toward(me, 0, 0);
  const attack = me.team === 0 ? 1 : -1;
  const at: Ball = { ...ball, x: ball.x + ball.vx * LEAD, z: ball.z + ball.vz * LEAD };
  // Being behind the ball counts for more than being near it: whoever is in front would have to run round it.
  const cost = (b: Body): number => Math.hypot(at.x - b.x, at.z - b.z) + ((at.x - b.x) * attack < 0 ? 2 : 0);
  const mates = round.bodies.filter((b) => b.team === me.team && b.alive).sort((a, b) => cost(a) - cost(b));
  const role = mates.indexOf(me);
  if (role === 0) return chase(round, me, at, attack, rand);
  const bully = shoveRival(round, me, rand);
  if (bully) return bully;
  // The last one stays between the ball and its own goal; the others wait beside the play for the ball to come loose.
  if (role === mates.length - 1) return toward(me, -attack * (PITCH_HALF - 1.8), Math.max(-GOAL_HALF, Math.min(GOAL_HALF, at.z * 0.6)));
  const wing = role % 2 === 1 ? 1 : -1;
  return toward(me, Math.max(-5.5, Math.min(5.5, at.x - attack * 1.5)), Math.max(-5, Math.min(5, at.z > 0 === wing > 0 ? at.z - 3.5 * Math.sign(at.z || 1) : at.z + wing * 3)));
}

function chase(round: Round, me: Body, ball: Ball, attack: number, rand: () => number): Input {
  // Aim somewhere between the posts, not always at the same spot; from its own half it clears along the side.
  const deep = ball.x * attack < -3.5;
  const tz = deep ? Math.sign(ball.z || rand() - 0.5) * 5 : (rand() * 2 - 1) * (GOAL_HALF - 1);
  const gx = attack * (deep ? 0 : PITCH_HALF + 1) - ball.x;
  const gz = tz - ball.z;
  const g = Math.hypot(gx, gz) || 1;
  const ux = gx / g;
  const uz = gz / g;
  const dx = ball.x - me.x;
  const dz = ball.z - me.z;
  const d = Math.hypot(dx, dz) || 1;
  const off = wrapAngle(Math.atan2(dx, dz) - Math.atan2(ux, uz));
  if (Math.abs(off) < KICK_ANGLE) {
    if (d < KICK_RANGE - 0.1 && me.shoveCooldown === 0 && rand() < 0.75) return { mx: ux, mz: uz, shove: true, dash: false };
    const run = toward(me, ball.x - ux * 0.6, ball.z - uz * 0.6);
    const leap = d > 3 && me.dashCooldown === 0 && rand() < 0.3 && lineSafe(round, me.x, me.z, me.x + run.mx * DASH_ROOM, me.z + run.mz * DASH_ROOM);
    return { ...run, dash: leap };
  }
  // On the wrong side: go round to the spot behind the ball, wide enough not to push it toward its own goal.
  const side = off > 0 ? 1 : -1;
  const wide = Math.abs(off) > 1.6 ? 1.7 : 0.6;
  const lim = PITCH_HALF - 0.6;
  const x = ball.x - ux * 1.5 - uz * wide * side;
  const z = ball.z - uz * 1.5 + ux * wide * side;
  return toward(me, Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, z)));
}

/** A rival in reach gets shoved now and then, never hard on purpose toward the rim: the ball matters more. */
function shoveRival(round: Round, me: Body, rand: () => number): Input | null {
  if (me.shoveCooldown !== 0 || rand() > 0.25) return null;
  for (const o of round.bodies) {
    if (o.team === me.team || !o.alive || !o.grounded) continue;
    const d = Math.hypot(o.x - me.x, o.z - me.z);
    if (d < SHOVE_RANGE - 0.1 && d > 1e-6) return { mx: (o.x - me.x) / d, mz: (o.z - me.z) / d, shove: true, dash: false };
  }
  return null;
}
