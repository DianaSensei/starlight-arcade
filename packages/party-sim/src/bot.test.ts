import { describe, expect, it } from 'vitest';
import { createBot, type Bot } from './bot';
import { lineSafe } from './bots/floor';
import { createRound, stepRound } from './round';
import type { Input, Round, RoundEvent } from './types';

const ids = (n: number) => Array.from({ length: n }, (_, k) => `b${k}`);

function play(seed: number, n: number, maxTicks = 3600): { round: Round; shoves: number; hits: number; log: string } {
  const round = createRound(seed, ids(n));
  const bots = new Map<string, Bot>(round.bodies.map((b, k) => [b.id, createBot(b.id, seed * 31 + k)]));
  let shoves = 0;
  let hits = 0;
  const events: RoundEvent[] = [];
  while (round.phase === 'running' && round.tick < maxTicks) {
    const inputs: Record<string, Input> = {};
    for (const b of round.bodies) inputs[b.id] = bots.get(b.id)!.think(round);
    const ev = stepRound(round, inputs);
    events.push(...ev);
    for (const e of ev) if (e.t === 'shove') { shoves++; hits += e.hit.length; }
  }
  return { round, shoves, hits, log: JSON.stringify(round.bodies.map((b) => [b.x, b.z, b.outTick])) };
}

describe('lineSafe', () => {
  it('refuses a run across a hole or off the arena, allows solid floor', () => {
    const r = createRound(1, ['a']);
    expect(lineSafe(r, 0, 0, 3, 0)).toBe(true);
    expect(lineSafe(r, 0, 0, 20, 0)).toBe(false);
    const t = r.tiles.find((x) => x.i === 5 && x.j === 4)!;
    t.state = 'gone';
    expect(lineSafe(r, 0, 0, 3.5, 0)).toBe(false);
  });
  it('allows a shaking tile only when the runner is across in time', () => {
    const r = createRound(1, ['a']);
    const t = r.tiles.find((x) => x.i === 5 && x.j === 4)!;
    t.state = 'shaking';
    t.timer = 1;
    expect(lineSafe(r, 0, 0, 3.5, 0)).toBe(false);
    t.timer = 20;
    expect(lineSafe(r, 0, 0, 3.5, 0)).toBe(true);
  });
});

describe('bots', () => {
  it('play a repeatable round: the same seed gives the same result', () => {
    expect(play(5, 6).log).toBe(play(5, 6).log);
  });
  it('end a round with one winner, in a sensible time', () => {
    for (const n of [2, 4, 8]) {
      for (let seed = 1; seed <= 5; seed++) {
        const { round } = play(seed, n);
        expect(round.phase).toBe('over');
        expect(round.tick / 30).toBeGreaterThan(5);
        expect(round.placements.filter((p) => p.place === 1).length).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it('shove each other, and sometimes hit', () => {
    let shoves = 0;
    let hits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = play(seed, 8);
      shoves += r.shoves;
      hits += r.hits;
    }
    expect(shoves).toBeGreaterThan(0);
    expect(hits).toBeGreaterThan(0);
  });
  it('do nothing when out or falling', () => {
    const r = createRound(1, ['a', 'b']);
    const bot = createBot('a', 1);
    r.bodies[0].alive = false;
    expect(bot.think(r)).toEqual({ mx: 0, mz: 0, shove: false, dash: false });
    r.bodies[0].alive = true;
    r.bodies[0].grounded = false;
    expect(bot.think(r)).toEqual({ mx: 0, mz: 0, shove: false, dash: false });
  });
});
