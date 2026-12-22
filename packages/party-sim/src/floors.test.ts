import { describe, expect, it } from 'vitest';
import { FLOORS, floorKind, pickFloor } from './arena';
import { ICE_ACCEL_FACTOR, PAD_SPEED, TICK_HZ } from './constants';
import { createRound, stepRound } from './round';
import { TILE_ICE, TILE_PAD, TILE_PLAIN } from './types';

const idle = { mx: 0, mz: 0, shove: false, dash: false };

describe('floors', () => {
  it('every floor shows up for some seed, and the pick is fixed by the seed', () => {
    const seen = new Set(Array.from({ length: 64 }, (_, s) => pickFloor('collapse', s * 512)));
    expect([...seen].sort()).toEqual([...FLOORS].sort());
    expect(pickFloor('stars', 12345)).toBe(pickFloor('stars', 12345));
  });

  it('the sweeper never gets pads', () => {
    for (let s = 0; s < 64; s++) expect(['plain', 'ice']).toContain(pickFloor('sweep', s * 512));
  });

  it('ice is the middle, pads are on the spokes, the edge stays plain', () => {
    expect(floorKind('ice', 4, 4)).toBe(TILE_ICE);
    expect(floorKind('ice', 0, 4)).toBe(TILE_PLAIN);
    expect(floorKind('pads', 7, 4)).toBe(TILE_PAD);
    expect(floorKind('pads', 4, 4)).toBe(TILE_PLAIN);
    expect(floorKind('plain', 4, 4)).toBe(TILE_PLAIN);
    expect(floorKind('mixed', 4, 4)).toBe(TILE_ICE);
    expect(floorKind('mixed', 4, 1)).toBe(TILE_PAD);
  });

  it('a body on ice keeps sliding after the keys are let go', () => {
    const run = (floor: 'plain' | 'ice') => {
      const r = createRound(1, ['a', 'b'], 'collapse', 'classic', floor);
      r.nextEventTick = Infinity;
      const a = r.bodies[0];
      // Put it on the middle and give it a run.
      a.x = 0;
      a.z = 0;
      a.vx = 4;
      for (let t = 0; t < 6; t++) stepRound(r, { a: idle });
      return a.vx;
    };
    expect(run('ice')).toBeGreaterThan(run('plain') + 1.5);
  });

  it('ice is slower to get going', () => {
    const r = createRound(1, ['a', 'b'], 'collapse', 'classic', 'ice');
    r.nextEventTick = Infinity;
    const a = r.bodies[0];
    a.x = 0;
    a.z = 0;
    stepRound(r, { a: { ...idle, mx: 1 } });
    expect(a.vx).toBeLessThan(1);
    expect(ICE_ACCEL_FACTOR).toBeLessThan(1);
  });

  it('a pad springs a running body on and leaves a standing one alone', () => {
    const r = createRound(1, ['a', 'b'], 'collapse', 'classic', 'pads');
    r.nextEventTick = Infinity;
    const a = r.bodies[0];
    const x = 6; // tile column 7: a pad
    a.x = x;
    a.z = 0;
    stepRound(r, { a: { ...idle, mx: -1 } }); // running (the steer gives it some speed first)
    a.vx = -3;
    stepRound(r, { a: { ...idle, mx: -1 } });
    expect(Math.abs(a.vx)).toBeGreaterThan(PAD_SPEED - 0.01);
    const r2 = createRound(1, ['a', 'b'], 'collapse', 'classic', 'pads');
    r2.nextEventTick = Infinity;
    r2.bodies[0].x = x;
    r2.bodies[0].z = 0;
    for (let t = 0; t < TICK_HZ; t++) stepRound(r2, { a: idle });
    expect(Math.abs(r2.bodies[0].vx)).toBeLessThan(0.01);
  });

  it('is deterministic on every floor', () => {
    for (const floor of FLOORS) {
      const go = () => {
        const r = createRound(77, ['a', 'b', 'c'], 'collapse', 'classic', floor);
        for (let t = 0; t < 200; t++) stepRound(r, { a: { ...idle, mx: Math.sin(t / 9), mz: Math.cos(t / 7) }, b: { ...idle, mx: 1 } });
        return JSON.stringify(r);
      };
      expect(go()).toBe(go());
    }
  });
});
