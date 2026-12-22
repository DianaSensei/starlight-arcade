import { describe, expect, it } from 'vitest';
import { cloneRound, createRound, stepRound } from './round';
import { ITEM_FIRST_TICKS, ITEM_MAX, MAX_SPEED, SHIELD_POWER_TICKS, SHOVE_IMPULSE, SPEED_POWER_FACTOR, SPEED_POWER_TICKS } from './constants';
import { POWER_MIGHTY, POWER_NONE, POWER_SHIELD, POWER_SPEED, type Round } from './types';

const run = (r: Round, ticks: number) => {
  for (let k = 0; k < ticks; k++) stepRound(r, {});
};

describe('power-ups', () => {
  it('appear on solid floor after a while, never more than the cap, never on the same spot', () => {
    const r = createRound(7, ['a', 'b'], 'stars'); // the floor stays put here
    run(r, ITEM_FIRST_TICKS - 1);
    expect(r.items.length).toBe(0);
    run(r, 2);
    expect(r.items.length).toBe(1);
    run(r, 1500);
    expect(r.items.length).toBeLessThanOrEqual(ITEM_MAX);
    expect(r.items.length).toBeGreaterThan(0);
    const spots = new Set(r.items.map((i) => `${i.x},${i.z}`));
    expect(spots.size).toBe(r.items.length);
    for (const i of r.items) expect([1, 2, 3]).toContain(i.kind);
  });

  it('are picked up by walking over them, replace the held power and run out', () => {
    const r = createRound(7, ['a'], 'stars'); // no floor falls away here
    r.items.push({ kind: POWER_SPEED, x: 0, z: 0 });
    r.bodies[0].x = 0;
    r.bodies[0].z = 0;
    const ev = stepRound(r, {});
    expect(ev.some((e) => e.t === 'pickup' && e.id === 'a' && e.kind === POWER_SPEED)).toBe(true);
    expect(r.items.length).toBe(0);
    expect(r.bodies[0].power).toBe(POWER_SPEED);
    expect(r.bodies[0].powerLeft).toBeGreaterThan(SPEED_POWER_TICKS - 3);
    r.items.push({ kind: POWER_SHIELD, x: r.bodies[0].x, z: r.bodies[0].z });
    stepRound(r, {});
    expect(r.bodies[0].power).toBe(POWER_SHIELD);
    let ended = false;
    for (let k = 0; k < SHIELD_POWER_TICKS + 5; k++) if (stepRound(r, {}).some((e) => e.t === 'powerEnd')) ended = true;
    expect(ended).toBe(true);
    expect(r.bodies[0].power).toBe(POWER_NONE);
  });

  it('speed runs faster than the normal top speed', () => {
    const r = createRound(1, ['a']);
    r.bodies[0].x = 0;
    r.bodies[0].z = 0;
    r.bodies[0].power = POWER_SPEED;
    r.bodies[0].powerLeft = 100;
    for (let k = 0; k < 20; k++) stepRound(r, { a: { mx: 0, mz: 0.0001 + 1 } });
    const v = Math.hypot(r.bodies[0].vx, r.bodies[0].vz);
    expect(v).toBeGreaterThan(MAX_SPEED * 1.2);
    expect(v).toBeLessThanOrEqual(MAX_SPEED * SPEED_POWER_FACTOR + 1e-6);
  });

  it('a shield turns a shove away, a mighty shove pushes harder than a plain one', () => {
    const setup = (power: number, shover: number) => {
      const r = createRound(1, ['a', 'b']);
      r.bodies[0].x = 0;
      r.bodies[0].z = 0;
      r.bodies[1].x = 0;
      r.bodies[1].z = 1;
      r.bodies[0].power = shover;
      r.bodies[0].powerLeft = 100;
      r.bodies[1].power = power;
      r.bodies[1].powerLeft = 100;
      stepRound(r, { a: { mx: 0, mz: 1, shove: true } });
      return r.bodies[1].vz;
    };
    const plain = setup(POWER_NONE, POWER_NONE);
    expect(plain).toBeGreaterThan(SHOVE_IMPULSE * 0.5);
    expect(setup(POWER_SHIELD, POWER_NONE)).toBeLessThan(0.5);
    expect(setup(POWER_NONE, POWER_MIGHTY)).toBeGreaterThan(plain * 1.4);
  });

  it('keep the round deterministic and copyable', () => {
    const a = createRound(99, ['a', 'b', 'c'], 'stars');
    const b = createRound(99, ['a', 'b', 'c'], 'stars');
    run(a, 900);
    run(b, 900);
    expect(a.items).toEqual(b.items);
    const c = cloneRound(a);
    c.items[0] && (c.items[0].x = 1234);
    expect(a.items.some((i) => i.x === 1234)).toBe(false);
  });
});
