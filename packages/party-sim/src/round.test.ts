import { describe, expect, it } from 'vitest';
import { TILE_COUNT, tileIndexAt } from './arena';
import {
  BODY_RADIUS,
  ELIMINATION_Y,
  FORCE_START_TICKS,
  ROUND_LIMIT_TICKS,
  SHOVE_COOLDOWN_TICKS,
  SHOVE_IMPULSE,
  TILE_DWELL_TICKS,
  TILE_SHAKE_TICKS,
} from './constants';
import { aliveCount } from './ops';
import { bodyById, cloneRound, createRound, stepRound } from './round';
import type { Input, Round, RoundEvent } from './types';

const NONE: Record<string, Input> = {};
const run = (r: Round, ticks: number, inputs: Record<string, Partial<Input>> = NONE): RoundEvent[] => {
  const all: RoundEvent[] = [];
  for (let t = 0; t < ticks; t++) all.push(...stepRound(r, inputs));
  return all;
};
/** Puts every tile back to solid, so a test about movement is not about the floor. */
const pinSolid = (r: Round): void => {
  for (const t of r.tiles) {
    t.state = 'solid';
    t.timer = 0;
  }
};
/** Like `run`, with the whole floor kept solid. */
const runSolid = (r: Round, ticks: number, inputs: Record<string, Partial<Input>> = NONE): RoundEvent[] => {
  const all: RoundEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    all.push(...stepRound(r, inputs));
    pinSolid(r);
  }
  return all;
};
/** Like `run`, with only the middle tile kept solid (whoever stands there never loses the floor). */
const runMid = (r: Round, ticks: number): void => {
  for (let t = 0; t < ticks; t++) {
    stepRound(r, NONE);
    const mid = r.tiles.find((x) => x.i === 4 && x.j === 4)!;
    mid.state = 'solid';
    mid.timer = 0;
  }
};
const stats = (r: Round) => ({ solid: r.tiles.filter((t) => t.state === 'solid').length, shaking: r.tiles.filter((t) => t.state === 'shaking').length, gone: r.tiles.filter((t) => t.state === 'gone').length });

describe('createRound', () => {
  it('puts every body on a tile, facing the middle', () => {
    for (let n = 1; n <= 8; n++) {
      const r = createRound(1, Array.from({ length: n }, (_, k) => `p${k}`));
      expect(r.tiles.length).toBe(TILE_COUNT);
      for (const b of r.bodies) {
        expect(tileIndexAt(b.x, b.z)).toBeGreaterThanOrEqual(0);
        // facing 0 is +z; a body at +z faces -z.
        expect(Math.sin(b.facing) * b.x + Math.cos(b.facing) * b.z).toBeLessThan(0);
      }
    }
  });
  it('refuses a bad player list', () => {
    expect(() => createRound(1, [])).toThrow();
    expect(() => createRound(1, ['a', 'a'])).toThrow();
    expect(() => createRound(1, Array.from({ length: 9 }, (_, k) => `p${k}`))).toThrow();
  });
  it('spaces eight bodies so none start touching', () => {
    const r = createRound(1, Array.from({ length: 8 }, (_, k) => `p${k}`));
    for (const a of r.bodies) for (const b of r.bodies) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(BODY_RADIUS * 2);
  });
});

describe('tiles', () => {
  it('shakes the tile someone lingers on and drops it exactly TILE_SHAKE_TICKS later', () => {
    const r = createRound(1, ['a', 'b']);
    expect(run(r, TILE_DWELL_TICKS - 1).filter((e) => e.t === 'tileShake').length).toBe(0);
    const ev = run(r, 1);
    expect(ev.filter((e) => e.t === 'tileShake').length).toBe(2);
    const start = r.tick;
    let fallAt = -1;
    for (let t = 0; t < TILE_SHAKE_TICKS + 3 && fallAt < 0; t++) if (stepRound(r, NONE).some((e) => e.t === 'tileFall')) fallAt = r.tick;
    expect(fallAt - start).toBe(TILE_SHAKE_TICKS);
  });
  it('does not shake a tile that is only run across', () => {
    const r = createRound(1, ['a']);
    r.bodies[0].x = -6;
    r.bodies[0].z = 0;
    const ev: RoundEvent[] = [];
    for (let t = 0; t < 40; t++) ev.push(...stepRound(r, { a: { mx: 1, mz: 0 } }));
    expect(ev.filter((e) => e.t === 'tileShake').length).toBe(0);
    expect(r.bodies[0].x).toBeGreaterThan(0.5); // it really crossed several tiles
  });
  it('forgets a short stay: stepping off lets the count wear away', () => {
    const r = createRound(1, ['a']);
    const b = r.bodies[0];
    b.x = 0.2; b.z = 0;
    run(r, TILE_DWELL_TICKS - 5);
    const mid = r.tiles.find((x) => x.i === 4 && x.j === 4)!;
    expect(mid.dwell).toBe(TILE_DWELL_TICKS - 5);
    expect(mid.state).toBe('solid');
    b.x = 2.5; // next tile
    run(r, 4);
    expect(mid.dwell).toBe(TILE_DWELL_TICKS - 9);
  });
  it('leaves tiles nobody touches alone', () => {
    const r = createRound(1, ['a', 'b']);
    run(r, TILE_DWELL_TICKS + 5);
    expect(stats(r).shaking + stats(r).gone).toBe(2);
  });
  it('forces collapse after FORCE_START_TICKS, on an edge tile', () => {
    const r = createRound(7, ['a', 'b']);
    r.nextEventTick = Infinity; // no quake: only the forced collapse takes floor away
    // Park both players on the middle tile, which is kept solid, so only the forced collapse takes floor away.
    for (const b of r.bodies) {
      b.x = b.id === 'a' ? -0.3 : 0.3;
      b.z = 0;
    }
    runMid(r, FORCE_START_TICKS);
    const others = () => r.tiles.filter((t) => !(t.i === 4 && t.j === 4) && t.state !== 'solid');
    expect(others().length).toBe(0);
    runMid(r, 1);
    expect(others().length).toBe(1);
    expect(Math.hypot(others()[0].i - 4, others()[0].j - 4)).toBeGreaterThan(3);
  });
});

describe('falling and winning', () => {
  it('drops a body that walks off the edge and ends the round with the other as winner', () => {
    const r = createRound(1, ['a', 'b']);
    const a = bodyById(r, 'a')!;
    const out = runSolid(r, 200, { a: { mx: Math.sin(Math.atan2(a.x, a.z)), mz: Math.cos(Math.atan2(a.x, a.z)) } });
    expect(out.some((e) => e.t === 'out' && e.id === 'a')).toBe(true);
    expect(a.alive).toBe(false);
    expect(a.y).toBeLessThan(ELIMINATION_Y);
    expect(r.phase).toBe('over');
    expect(r.placements).toEqual([{ id: 'b', place: 1 }, { id: 'a', place: 2 }]);
  });
  it('does nothing once the round is over', () => {
    const r = createRound(1, ['a', 'b']);
    runSolid(r, 200, { a: { mx: 0, mz: 1 } });
    const snap = JSON.stringify(r);
    run(r, 10);
    expect(JSON.stringify(r)).toBe(snap);
  });
  it('lets one player run alone and ends when they fall', () => {
    const r = createRound(1, ['a']);
    runSolid(r, 60);
    expect(r.phase).toBe('running');
    const a = r.bodies[0];
    runSolid(r, 400, { a: { mx: Math.sin(a.facing + Math.PI), mz: Math.cos(a.facing + Math.PI) } });
    expect(r.phase).toBe('over');
    expect(r.placements).toEqual([{ id: 'a', place: 1 }]);
  });
  it('loses a player who just stands still: their tile falls from under them', () => {
    const r = createRound(1, ['a', 'b']);
    run(r, 150);
    expect(r.phase).toBe('over');
    expect(aliveCount(r)).toBe(0);
    expect(r.placements.map((p) => p.place)).toEqual([1, 1]);
  });
  it('ends by itself at the time limit with every survivor sharing first place', () => {
    const r = createRound(1, ['a', 'b']);
    r.nextEventTick = Infinity;
    runSolid(r, ROUND_LIMIT_TICKS + 5);
    expect(r.phase).toBe('over');
    expect(r.tick).toBe(ROUND_LIMIT_TICKS);
    expect(aliveCount(r)).toBe(2);
    expect(r.placements.map((p) => p.place)).toEqual([1, 1]);
  });
  it('shares a place between bodies that go out on the same tick', () => {
    const r = createRound(1, ['a', 'b', 'c']);
    // c falls first; a and b fall on the very same tick.
    bodyById(r, 'c')!.y = ELIMINATION_Y - 1;
    r.bodies[2].grounded = false;
    run(r, 1);
    for (const id of ['a', 'b']) {
      const b = bodyById(r, id)!;
      b.y = ELIMINATION_Y - 1;
      b.grounded = false;
    }
    run(r, 1);
    expect(r.phase).toBe('over');
    expect(Object.fromEntries(r.placements.map((p) => [p.id, p.place]))).toEqual({ a: 1, b: 1, c: 3 });
  });
});

describe('shove', () => {
  const duel = (): Round => {
    const r = createRound(1, ['a', 'b']);
    const a = r.bodies[0];
    const b = r.bodies[1];
    a.x = -0.4; a.z = 0; a.facing = Math.PI / 2;
    b.x = 0.6; b.z = 0; b.facing = -Math.PI / 2;
    return r;
  };
  it('pushes a body in reach away from the shover', () => {
    const r = duel();
    const ev = stepRound(r, { a: { mx: 1, mz: 0, shove: true } });
    const shove = ev.find((e) => e.t === 'shove');
    expect(shove).toEqual({ t: 'shove', id: 'a', hit: ['b'] });
    const b = bodyById(r, 'b')!;
    expect(b.vx).toBeGreaterThan(SHOVE_IMPULSE * 0.8);
    expect(Math.abs(b.vz)).toBeLessThan(1e-9);
  });
  it('misses a body out of reach or behind', () => {
    const r = duel();
    const ev = stepRound(r, { a: { mx: -1, mz: 0, shove: true } });
    expect(ev.find((e) => e.t === 'shove')).toEqual({ t: 'shove', id: 'a', hit: [] });
    expect(bodyById(r, 'b')!.vx).toBe(0);
    const far = duel();
    bodyById(far, 'b')!.x = 3;
    expect((stepRound(far, { a: { mx: 1, mz: 0, shove: true } }).find((e) => e.t === 'shove') as { hit: string[] }).hit).toEqual([]);
  });
  it('can only be used again after the cooldown', () => {
    const r = duel();
    const shoved = (): boolean => runSolid(r, 1, { a: { shove: true } }).some((e) => e.t === 'shove');
    expect(shoved()).toBe(true);
    for (let t = 0; t < SHOVE_COOLDOWN_TICKS - 1; t++) expect(shoved()).toBe(false);
    expect(shoved()).toBe(true);
  });
  it('is order independent: two bodies shoving each other both fly apart', () => {
    const r = duel();
    stepRound(r, { a: { mx: 1, mz: 0, shove: true }, b: { mx: -1, mz: 0, shove: true } });
    expect(bodyById(r, 'a')!.vx).toBeLessThan(-SHOVE_IMPULSE * 0.5);
    expect(bodyById(r, 'b')!.vx).toBeGreaterThan(SHOVE_IMPULSE * 0.5);
  });
  it('sends a shoved body off the floor edge', () => {
    const r = createRound(1, ['a', 'b']);
    const a = r.bodies[0];
    const b = r.bodies[1];
    // b stands near the rim, a right behind it, pushing outward.
    b.x = 0; b.z = 8.3;
    a.x = 0; a.z = 7.5; a.facing = 0;
    runSolid(r, 1, { a: { mx: 0, mz: 1, shove: true } });
    runSolid(r, 120);
    expect(b.alive).toBe(false);
    expect(a.alive).toBe(true);
  });
});

describe('collisions', () => {
  it('keeps two bodies from overlapping', () => {
    const r = createRound(1, ['a', 'b']);
    const [a, b] = r.bodies;
    a.x = -3; a.z = 0; b.x = 3; b.z = 0;
    for (let t = 0; t < 120; t++) {
      stepRound(r, { a: { mx: 1, mz: 0 }, b: { mx: -1, mz: 0 } });
      if (a.alive && b.alive) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(BODY_RADIUS * 2 - 1e-6);
    }
  });
  it('separates bodies placed exactly on top of each other', () => {
    const r = createRound(1, ['a', 'b']);
    const [a, b] = r.bodies;
    a.x = b.x = 0; a.z = b.z = 0;
    stepRound(r, NONE);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(BODY_RADIUS * 2 - 1e-6);
  });
});

describe('cloneRound', () => {
  it('shares nothing with the original', () => {
    const r = createRound(3, ['a', 'b']);
    const c = cloneRound(r);
    run(c, 10, { a: { mx: 1, mz: 0 } });
    expect(r.tick).toBe(0);
    expect(r.bodies[0].vx).toBe(0);
    expect(r.tiles.every((t) => t.state === 'solid')).toBe(true);
  });
});
