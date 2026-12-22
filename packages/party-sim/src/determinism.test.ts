import { describe, expect, it } from 'vitest';
import { nextRandom } from './rng';
import { cloneRound, createRound, stepRound } from './round';
import type { Input, Round } from './types';

/** A fixed pseudo-random play: every player's keys change every few ticks. */
function script(seed: number): (tick: number, id: string) => Partial<Input> {
  return (tick, id) => {
    const slot = Math.floor(tick / 5);
    let s = (seed ^ (slot * 2654435761) ^ [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) >>> 0;
    const a = nextRandom(s); s = a.state;
    const b = nextRandom(s); s = b.state;
    const c = nextRandom(s);
    return { mx: a.value * 2 - 1, mz: b.value * 2 - 1, shove: c.value < 0.12 };
  };
}

function play(r: Round, ids: string[], seed: number, ticks: number): void {
  const input = script(seed);
  for (let t = 0; t < ticks && r.phase === 'running'; t++) {
    const inputs: Record<string, Partial<Input>> = {};
    for (const id of ids) inputs[id] = input(r.tick, id);
    stepRound(r, inputs);
  }
}

describe('determinism', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  it('the same seed and inputs give the same round after 3600 ticks', () => {
    for (const seed of [1, 42, 99991]) {
      const x = createRound(seed, ids);
      const y = createRound(seed, ids);
      play(x, ids, seed, 3600);
      play(y, ids, seed, 3600);
      expect(JSON.stringify(x)).toBe(JSON.stringify(y));
    }
  });
  it('a copy taken midway finishes exactly like the original', () => {
    const x = createRound(5, ids);
    play(x, ids, 5, 400);
    const y = cloneRound(x);
    play(x, ids, 5, 3000);
    play(y, ids, 5, 3000);
    expect(JSON.stringify(x)).toBe(JSON.stringify(y));
  });
  it('different seeds give different forced collapses', () => {
    const x = createRound(1, ['a', 'b']);
    const y = createRound(2, ['a', 'b']);
    for (const r of [x, y]) for (const b of r.bodies) { b.x = b.id === 'a' ? -0.3 : 0.3; b.z = 0; }
    for (let t = 0; t < 1500; t++) {
      for (const r of [x, y]) {
        stepRound(r, {});
        const mid = r.tiles.find((q) => q.i === 4 && q.j === 4)!; // keep the floor under the players
        mid.state = 'solid';
        mid.timer = 0;
      }
    }
    expect(JSON.stringify(x.tiles)).not.toBe(JSON.stringify(y.tiles));
  });
  it('never produces a non-finite number, whatever is sent', () => {
    const r = createRound(3, ids);
    for (let t = 0; t < 600 && r.phase === 'running'; t++) {
      const bad: Record<string, Partial<Input>> = {};
      for (const id of ids) bad[id] = { mx: t % 2 ? NaN : 1e9, mz: t % 3 ? -Infinity : 0.5, shove: t % 7 === 0 };
      stepRound(r, bad);
    }
    for (const b of r.bodies) for (const v of [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.facing]) expect(Number.isFinite(v)).toBe(true);
  });
});
