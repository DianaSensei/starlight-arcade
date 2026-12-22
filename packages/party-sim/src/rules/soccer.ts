import { kickBall, rollBall, touchBall } from '../ball';
import { BALL_RADIUS, BALL_STUCK_TICKS, PITCH_HALF, SOCCER_CLOCK_TICKS, SOCCER_GOALS_TO_WIN, SOCCER_KICKOFF_TICKS, SOCCER_LIMIT_TICKS, SPEED_POWER_TICKS } from '../constants';
import { random, ranked } from '../ops';
import { windOf } from '../round';
import { EVENT_WIND, POWER_NONE, POWER_SPEED, type Body, type Match, type Round } from '../types';
import type { GameRules, TickContext } from './types';

/** Two teams as even as can be, drawn from the round's dice, so friends do not always play on the same side. */
function drawTeams(r: Round): void {
  const order = r.bodies.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) {
    const o = Math.floor(random(r) * (k + 1));
    [order[k], order[o]] = [order[o], order[k]];
  }
  order.forEach((who, k) => (r.bodies[who].team = k % 2));
}

/** Puts a body on its kick-off spot: its own half, the team spread across the field, facing the middle. */
function lineUp(r: Round, b: Body): void {
  const mates = r.bodies.filter((o) => o.team === b.team);
  const k = mates.indexOf(b);
  const side = b.team === 0 ? -1 : 1;
  b.x = side * (k % 2 === 0 ? 3 : 5);
  b.z = (k - (mates.length - 1) / 2) * 2.6;
  b.y = 0;
  b.vx = b.vy = b.vz = 0;
  b.facing = Math.atan2(-side, 0);
  b.grounded = true;
}

const decided = (r: Round, m: Match): boolean => m.goals[0] !== m.goals[1] && (Math.max(...m.goals) >= SOCCER_GOALS_TO_WIN || r.tick >= SOCCER_CLOCK_TICKS);

/** One team is a player short: its players run faster all match (another power-up replaces it while it lasts). */
function helpShortTeam(r: Round): void {
  const size = [0, 1].map((team) => r.bodies.filter((b) => b.team === team).length);
  if (r.startCount < 2 || size[0] === size[1]) return;
  const short = size[0] < size[1] ? 0 : 1;
  for (const b of r.bodies) {
    if (b.team !== short || (b.power !== POWER_NONE && b.power !== POWER_SPEED)) continue;
    b.power = POWER_SPEED;
    b.powerLeft = SPEED_POWER_TICKS;
  }
}

function touched(r: Round, m: Match, who: number): void {
  m.last = who;
  m.touch[r.bodies[who].team] = who;
}

/** The shove key next to the ball is a kick. */
function kicks(r: Round, m: Match, ctx: TickContext): void {
  for (const e of ctx.events) {
    if (e.t !== 'shove') continue;
    const who = r.bodies.findIndex((b) => b.id === e.id);
    if (who < 0 || !kickBall(m.ball, r.bodies[who], ctx.inputs[who])) continue;
    touched(r, m, who);
    ctx.events.push({ t: 'kick', id: e.id });
  }
}

function playBall(r: Round, m: Match, ctx: TickContext): void {
  rollBall(m.ball, windOf(r));
  r.bodies.forEach((b, who) => {
    if (b.alive && b.grounded && touchBall(m.ball, b)) touched(r, m, who);
  });
  if (m.wait > 0) {
    if (--m.wait > 0 || decided(r, m)) return;
    m.ball = { x: 0, z: 0, vx: 0, vz: 0 };
    m.last = -1;
    m.touch = [-1, -1];
    for (const b of r.bodies) lineUp(r, b);
    ctx.events.push({ t: 'kickoff' });
    return;
  }
  if (Math.abs(m.ball.x) > PITCH_HALF + 0.3) {
    const team = m.ball.x > 0 ? 0 : 1;
    m.goals[team]++;
    m.wait = SOCCER_KICKOFF_TICKS;
    const by = r.bodies[m.touch[team]];
    if (by) by.score++;
    ctx.events.push({ t: 'goal', team, id: by?.id ?? '' });
    return;
  }
  // Nobody can get behind a ball that lies against the boards: after a while it rolls back by itself.
  const edge = PITCH_HALF - BALL_RADIUS - 0.3;
  const idle = Math.hypot(m.ball.vx, m.ball.vz) < 0.4 && (Math.abs(m.ball.x) > edge || Math.abs(m.ball.z) > edge);
  m.still = idle ? m.still + 1 : 0;
  if (m.still < BALL_STUCK_TICKS) return;
  m.still = 0;
  const d = Math.hypot(m.ball.x, m.ball.z);
  m.ball.vx = (-m.ball.x / d) * 6;
  m.ball.vz = (-m.ball.z / d) * 6;
}

/** "Đá bóng đội": two teams, one ball. Three goals win, or the lead when the clock runs out; a draw goes to a golden goal. */
export const soccer: GameRules = {
  events: [EVENT_WIND],
  limitTicks: SOCCER_LIMIT_TICKS,
  clock: SOCCER_CLOCK_TICKS,
  setup(r) {
    drawTeams(r);
    for (const b of r.bodies) lineUp(r, b);
    r.match = { ball: { x: 0, z: 0, vx: 0, vz: 0 }, goals: [0, 0], wait: 0, last: -1, touch: [-1, -1], still: 0 };
  },
  beforeMove(r, ctx) {
    if (r.match) kicks(r, r.match, ctx);
  },
  play(r, ctx) {
    helpShortTeam(r);
    if (r.match) playBall(r, r.match, ctx);
  },
  fell(r, b, ctx) {
    lineUp(r, b);
    ctx.events.push({ t: 'respawn', id: b.id });
    return true;
  },
  // The last goal is seen going in before the round ends.
  over: (r) => !!r.match && r.match.wait === 0 && decided(r, r.match),
  rank: (r) => ranked(r, (b) => r.match?.goals[b.team] ?? 0),
};
