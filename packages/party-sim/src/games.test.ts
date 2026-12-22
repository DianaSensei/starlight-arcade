import { describe, expect, it } from 'vitest';
import { createBot, createRound, cloneRound, stepRound, sweepBars } from './index';
import { STAR_MAX, STAR_START, STARS_ROUND_TICKS, SWEEP_HUB, SWEEP_KNOCK } from './constants';
import { GAME_IDS, type Input, type Round, type RoundEvent } from './types';

const ids = (n: number) => Array.from({ length: n }, (_, k) => `p${k + 1}`);
const idle: Input = { mx: 0, mz: 0, shove: false };

/** Runs a whole round with a bot for each body. */
function botRound(game: (typeof GAME_IDS)[number], n: number, seed: number): { round: Round; events: RoundEvent[] } {
  const r = createRound(seed, ids(n), game);
  const bots = r.bodies.map((b, k) => createBot(b.id, seed * 31 + k));
  const events: RoundEvent[] = [];
  for (let t = 0; t < 4000 && r.phase === 'running'; t++) {
    const inputs: Record<string, Input> = {};
    r.bodies.forEach((b, k) => (inputs[b.id] = bots[k].think(r)));
    events.push(...stepRound(r, inputs));
  }
  return { round: r, events };
}

describe('every game', () => {
  for (const game of GAME_IDS) {
    it(`${game}: same seed, same round (with bots)`, () => {
      const a = botRound(game, 6, 11);
      const b = botRound(game, 6, 11);
      expect(a.round).toEqual(b.round);
      expect(a.events).toEqual(b.events);
      expect(a.round.phase).toBe('over');
      expect(a.round.placements.length).toBe(6);
      expect(a.round.placements[0].place).toBe(1);
    });
    it(`${game}: a round with one player ends`, () => {
      expect(botRound(game, 1, 4).round.phase).toBe('over');
    });
  }
  it('collapse is the default game', () => {
    expect(createRound(1, ids(2)).game).toBe('collapse');
  });
});

describe('star game', () => {
  it('starts with stars on the floor, never more than the cap', () => {
    const r = createRound(3, ids(2), 'stars');
    expect(r.stars.length).toBe(STAR_START);
    for (let t = 0; t < 600; t++) stepRound(r, {});
    expect(r.stars.length).toBeLessThanOrEqual(STAR_MAX);
    expect(r.stars.length).toBe(STAR_MAX);
  });

  it('gives a star to the body that stands on it', () => {
    const r = createRound(3, ids(2), 'stars');
    const star = r.stars[0];
    const b = r.bodies[0];
    b.x = star.x;
    b.z = star.z;
    const ev = stepRound(r, {});
    expect(b.score).toBe(1);
    expect(ev).toContainEqual({ t: 'star', id: 'p1', x: star.x, z: star.z });
    expect(r.stars.find((s) => s.x === star.x && s.z === star.z)).toBeUndefined();
  });

  it('keeps the floor whole however long someone stands still', () => {
    const r = createRound(3, ids(2), 'stars');
    for (let t = 0; t < 900; t++) stepRound(r, {});
    expect(r.tiles.every((t) => t.state === 'solid')).toBe(true);
  });

  it('halves the stars of a body that falls and puts it back on its spot', () => {
    const r = createRound(3, ids(2), 'stars');
    const b = r.bodies[0];
    const spawn = { x: b.x, z: b.z };
    b.score = 7;
    b.x = 40; // far off the arena
    let respawned = false;
    for (let t = 0; t < 200 && !respawned; t++) respawned = stepRound(r, {}).some((e) => e.t === 'respawn' && e.id === 'p1');
    expect(respawned).toBe(true);
    expect(b.score).toBe(3);
    expect(b.alive).toBe(true);
    expect(b.x).toBeCloseTo(spawn.x, 6);
    expect(b.z).toBeCloseTo(spawn.z, 6);
    expect(b.y).toBe(0);
  });

  it('ends on time and ranks by stars, ties sharing a place', () => {
    const r = createRound(3, ids(3), 'stars');
    r.bodies[0].score = 5;
    r.bodies[1].score = 5;
    r.bodies[2].score = 2;
    r.tick = STARS_ROUND_TICKS - 1;
    stepRound(r, {});
    expect(r.phase).toBe('over');
    expect(r.placements.map((p) => [p.id, p.place])).toEqual([['p1', 1], ['p2', 1], ['p3', 3]]);
  });

  it('bots collect stars: a round of bots ends with stars taken', () => {
    const { round } = botRound('stars', 4, 9);
    expect(round.bodies.reduce((a, b) => a + b.score, 0)).toBeGreaterThan(8);
  });
});

describe('sweeper game', () => {
  it('has two bars opposite each other, turning faster over time', () => {
    const [a, b] = sweepBars(0);
    expect(a.x1).toBeCloseTo(0, 6);
    expect(a.z1).toBeGreaterThan(0);
    expect(b.z1).toBeLessThan(0);
    const early = sweepBars(30)[0].angle - sweepBars(0)[0].angle;
    const late = sweepBars(1230)[0].angle - sweepBars(1200)[0].angle;
    expect(late).toBeGreaterThan(early);
  });

  it('throws a body in the way of a bar clear of it', () => {
    const r = createRound(3, ids(2), 'sweep');
    const b = r.bodies[0];
    // On the bar's side a moment after it passes: bar 0 points +z at tick 0, so stand just beside it.
    b.x = 0.5;
    b.z = 5;
    b.vx = b.vz = 0;
    r.bodies[1].x = -4;
    r.bodies[1].z = -4;
    stepRound(r, {});
    expect(Math.abs(b.vx)).toBeGreaterThan(SWEEP_KNOCK - 2.5); // thrown, less one tick of friction
  });

  it('leaves a body in the hub alone', () => {
    const r = createRound(3, ids(2), 'sweep');
    const b = r.bodies[0];
    b.x = 0;
    b.z = 0.2;
    b.vx = b.vz = 0;
    for (let t = 0; t < 120; t++) {
      b.vx = b.vz = 0;
      b.x = 0;
      b.z = 0.2;
      stepRound(r, {});
      if (t === 0) continue;
    }
    expect(Math.hypot(b.x, b.z)).toBeLessThan(SWEEP_HUB);
    expect(b.alive).toBe(true);
  });

  it('knocks idle bodies off in the end, and the round is over when one is left', () => {
    const r = createRound(3, ids(2), 'sweep');
    for (let t = 0; t < 2700 && r.phase === 'running'; t++) stepRound(r, {});
    expect(r.bodies.some((b) => !b.alive)).toBe(true);
    expect(r.phase).toBe('over');
  });

  it('shrinks the floor from the rim after a while', () => {
    const r = createRound(3, ids(1), 'sweep');
    const b = r.bodies[0];
    for (let t = 0; t < 1500; t++) {
      b.x = 0;
      b.z = 0.2;
      b.vx = b.vz = 0;
      stepRound(r, {});
    }
    expect(r.tiles.some((tile) => tile.state === 'gone')).toBe(true);
    // The tile in the middle is still there.
    expect(r.tiles.find((tile) => tile.i === 4 && tile.j === 4)!.state).toBe('solid');
  });

  it('bots survive a while: a round of 6 lasts several seconds', () => {
    const { round } = botRound('sweep', 6, 5);
    expect(round.tick).toBeGreaterThan(150);
  });
});

describe('cloneRound', () => {
  it('copies stars too', () => {
    const r = createRound(3, ids(2), 'stars');
    const c = cloneRound(r);
    c.stars[0].x = 99;
    expect(r.stars[0].x).not.toBe(99);
  });
});
