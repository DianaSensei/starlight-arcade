import { describe, expect, it } from 'vitest';
import {
  BALL_FRICTION,
  BALL_MAX_SPEED,
  BALL_RADIUS,
  BODY_RADIUS,
  createBot,
  createRound,
  GAME_IDS,
  GOAL_HALF,
  KICK_SPEED,
  kickBall,
  NET_X,
  PITCH_HALF,
  pickFloor,
  pickLayout,
  POWER_SPEED,
  rollBall,
  SOCCER_CLOCK_TICKS,
  SOCCER_GOALS_TO_WIN,
  SOCCER_KICKOFF_TICKS,
  SOCCER_LIMIT_TICKS,
  stepRound,
  tileIndexAt,
  touchBall,
  type Ball,
  type Input,
  type Round,
} from './index';

const ids = (n: number) => Array.from({ length: n }, (_, k) => `p${k}`);
const match = (n: number, seed = 5): Round => createRound(seed, ids(n), 'soccer', pickLayout('soccer', seed), pickFloor('soccer', seed));
const ballAt = (x: number, z: number, vx = 0, vz = 0): Ball => ({ x, z, vx, vz });
/** Sends the ball over a goal line at the next tick. */
const score = (r: Round, team: number) => {
  Object.assign(r.match!.ball, { x: (team === 0 ? 1 : -1) * PITCH_HALF, z: 0, vx: (team === 0 ? 1 : -1) * 12, vz: 0 });
  return stepRound(r, {});
};

describe('the football', () => {
  it('rolls to a stop, and stays inside the boards however hard it is hit', () => {
    const b = ballAt(0, 0, 3, 0);
    for (let k = 0; k < 30 * 5; k++) rollBall(b);
    expect(b.vx).toBe(0);
    expect(b.x).toBeGreaterThan(1);
    expect(b.x).toBeLessThan(3 / BALL_FRICTION + 3);
    for (let a = 0; a < 24; a++) {
      const h = ballAt(0, 3, Math.sin(a) * 60, Math.cos(a) * 60);
      for (let k = 0; k < 200; k++) {
        rollBall(h);
        expect(Math.hypot(h.vx, h.vz)).toBeLessThanOrEqual(BALL_MAX_SPEED + 1e-6);
        expect(Math.abs(h.z)).toBeLessThanOrEqual(PITCH_HALF - BALL_RADIUS + 1e-6);
        expect(Math.abs(h.x)).toBeLessThanOrEqual(NET_X - BALL_RADIUS + 1e-6);
        // Past the line only between the posts.
        if (Math.abs(h.x) > PITCH_HALF - BALL_RADIUS + 1e-6) expect(Math.abs(h.z)).toBeLessThanOrEqual(GOAL_HALF - BALL_RADIUS + 1e-6);
      }
    }
  });

  it('is pushed along by a body running into it and never overlaps it', () => {
    const b = ballAt(1, 0);
    expect(touchBall(b, { x: 0, z: 0, vx: 7, vz: 0, facing: 0 })).toBe(true);
    expect(b.vx).toBeGreaterThan(7);
    expect(Math.hypot(b.x, b.z)).toBeCloseTo(BODY_RADIUS + BALL_RADIUS, 6);
    expect(touchBall(ballAt(3, 0), { x: 0, z: 0, vx: 7, vz: 0, facing: 0 })).toBe(false);
  });

  it('stays in the net when somebody runs into it there', () => {
    const b = ballAt(8, GOAL_HALF - BALL_RADIUS - 0.1);
    for (let k = 0; k < 20; k++) {
      const x = b.x;
      touchBall(b, { x: 8, z: 0.9 + k * 0.05, vx: 0, vz: 5, facing: 0 });
      rollBall(b);
      expect(Math.abs(b.x - x)).toBeLessThan(0.6); // no jump
      expect(b.x).toBeGreaterThan(PITCH_HALF);
      expect(Math.abs(b.z)).toBeLessThanOrEqual(GOAL_HALF - BALL_RADIUS + 1e-6);
    }
  });

  it('flies the way the keys point when kicked, and only from close by and in front', () => {
    const me = { x: 0, z: 0, facing: 0, power: 0 };
    const b = ballAt(1.4, 0);
    expect(kickBall(b, me, { mx: 1, mz: 0 })).toBe(true);
    expect(b.vx).toBeCloseTo(KICK_SPEED, 6);
    expect(kickBall(ballAt(3, 0), me, { mx: 1, mz: 0 })).toBe(false);
    expect(kickBall(ballAt(-1.4, 0), me, { mx: 1, mz: 0 })).toBe(false);
  });
});

describe('the football game', () => {
  it('splits the players into even teams on their own halves, on the pitch', () => {
    for (let n = 1; n <= 8; n++) {
      const r = match(n, 100 + n);
      const sizes = [0, 1].map((t) => r.bodies.filter((b) => b.team === t).length);
      expect(sizes[0] + sizes[1]).toBe(n);
      expect(Math.abs(sizes[0] - sizes[1])).toBeLessThanOrEqual(1);
      for (const b of r.bodies) {
        expect(b.x * (b.team === 0 ? -1 : 1)).toBeGreaterThan(0);
        expect(r.tiles[tileIndexAt(b.x, b.z)].state).toBe('solid');
      }
    }
    // Who plays with whom changes with the seed.
    const pairs = new Set(Array.from({ length: 20 }, (_, s) => match(4, s + 1).bodies.map((b) => b.team).join('')));
    expect(pairs.size).toBeGreaterThan(3);
  });

  it('nobody has a team in the other games', () => {
    for (const game of GAME_IDS) if (game !== 'soccer') expect(createRound(3, ids(4), game).bodies.every((b) => b.team === -1)).toBe(true);
  });

  it('counts a goal, credits the last of that side to touch the ball, and kicks off again', () => {
    const r = match(4);
    const scorer = r.bodies.findIndex((b) => b.team === 0);
    const rival = r.bodies.findIndex((b) => b.team === 1);
    r.match!.touch = [scorer, rival];
    r.match!.last = rival;
    const ev = score(r, 0);
    expect(ev).toContainEqual({ t: 'goal', team: 0, id: r.bodies[scorer].id });
    expect(r.match!.goals).toEqual([1, 0]);
    expect(r.bodies[scorer].score).toBe(1);
    let kicked = false;
    for (let k = 0; k < SOCCER_KICKOFF_TICKS + 1; k++) {
      const e = stepRound(r, {});
      expect(e.some((x) => x.t === 'goal')).toBe(false); // one goal counts once
      kicked ||= e.some((x) => x.t === 'kickoff');
      if (kicked) break;
    }
    expect(kicked).toBe(true);
    expect(r.match!.ball).toEqual({ x: 0, z: 0, vx: 0, vz: 0 });
    expect(r.match!.touch).toEqual([-1, -1]);
  });

  it('ends at the third goal; the whole team wins', () => {
    const r = match(5);
    for (let g = 0; g < SOCCER_GOALS_TO_WIN; g++) {
      score(r, 1);
      for (let k = 0; k <= SOCCER_KICKOFF_TICKS && r.phase === 'running'; k++) stepRound(r, {});
    }
    expect(r.phase).toBe('over');
    const winners = r.bodies.filter((b) => b.team === 1);
    for (const p of r.placements) expect(p.place).toBe(winners.some((b) => b.id === p.id) ? 1 : 1 + winners.length);
  });

  it('a lead wins when the clock runs out; a draw goes on to a golden goal, and no goal is a draw', () => {
    // The ball is held in the middle: a wind could roll it into a goal with nobody playing.
    const wait = (r: Round, until: number) => {
      while (r.phase === 'running' && r.tick < until) {
        if (r.match!.wait === 0) Object.assign(r.match!.ball, ballAt(0, 0));
        stepRound(r, {});
      }
    };
    const lead = match(4);
    score(lead, 0);
    wait(lead, Infinity);
    expect(lead.tick).toBe(SOCCER_CLOCK_TICKS);
    const golden = match(4);
    wait(golden, SOCCER_CLOCK_TICKS + 30);
    expect(golden.phase).toBe('running');
    score(golden, 1);
    wait(golden, Infinity);
    expect(golden.tick).toBeLessThan(SOCCER_CLOCK_TICKS + 40 + SOCCER_KICKOFF_TICKS);
    expect(golden.placements.filter((p) => p.place === 1).length).toBe(2);
    const draw = match(4);
    wait(draw, Infinity);
    expect(draw.tick).toBe(SOCCER_LIMIT_TICKS);
    expect(draw.placements.every((p) => p.place === 1)).toBe(true);
  });

  it('a mate is never shoved, a rival is', () => {
    const r = match(4);
    const [a, mate] = r.bodies.filter((b) => b.team === 0);
    const rival = r.bodies.find((b) => b.team === 1)!;
    Object.assign(a, { x: 0, z: 4 });
    Object.assign(mate, { x: 1.1, z: 3.5 });
    Object.assign(rival, { x: 1.1, z: 4.45 });
    const shove = stepRound(r, { [a.id]: { mx: 1, mz: 0, shove: true } }).find((e) => e.t === 'shove');
    expect(shove).toEqual({ t: 'shove', id: a.id, hit: [rival.id] });
  });

  it('whoever falls off comes back; the side with a player less runs faster', () => {
    const r = match(3);
    const alone = [0, 1].map((t) => r.bodies.filter((b) => b.team === t)).find((s) => s.length === 1)![0];
    stepRound(r, {});
    expect(r.bodies.filter((b) => b.power === POWER_SPEED)).toEqual([alone]);
    Object.assign(alone, { z: 9, x: 4 });
    let back = false;
    for (let k = 0; k < 90 && !back; k++) back = stepRound(r, {}).some((e) => e.t === 'respawn' && e.id === alone.id);
    expect(back).toBe(true);
    expect(alone.alive).toBe(true);
  });

  it('a ball left against the boards comes back by itself', () => {
    const r = match(2);
    Object.assign(r.match!.ball, ballAt(5, PITCH_HALF - BALL_RADIUS));
    for (let k = 0; k < 30 * 7; k++) stepRound(r, {});
    expect(Math.abs(r.match!.ball.z)).toBeLessThan(PITCH_HALF - BALL_RADIUS - 1);
  });

  it('bots play a real match: goals fall, both sides win some, and the same seed gives the same match', () => {
    const play = (seed: number) => {
      const r = match(4, seed);
      const bots = r.bodies.map((b, k) => createBot(b.id, seed * 31 + k));
      let kicks = 0;
      while (r.phase === 'running') {
        const inp: Record<string, Input> = {};
        r.bodies.forEach((b, k) => (inp[b.id] = bots[k].think(r)));
        kicks += stepRound(r, inp).filter((e) => e.t === 'kick').length;
      }
      return { goals: r.match!.goals, kicks, tick: r.tick };
    };
    const all = Array.from({ length: 16 }, (_, s) => play(s + 1));
    expect(all.reduce((n, m) => n + m.goals[0] + m.goals[1], 0)).toBeGreaterThan(30);
    expect(all.some((m) => m.goals[0] > m.goals[1])).toBe(true);
    expect(all.some((m) => m.goals[1] > m.goals[0])).toBe(true);
    expect(all.every((m) => m.kicks > 0)).toBe(true);
    expect(play(3)).toEqual(all[2]);
  });
});
