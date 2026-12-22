import { describe, expect, it } from 'vitest';
import { BOMB_BLAST_RADIUS, BOMB_FIRST_TICKS, BOMB_FUSE_MIN_TICKS, BOMB_FUSE_TICKS, BOMB_GAP_TICKS, BOMB_LOCK_TICKS, MAX_SPEED } from './constants';
import { tileIndexAt } from './arena';
import { createBot } from './bot';
import { cloneRound, createRound, stepRound } from './round';
import { bombHolder, fuseTicks } from './rules/bomb';
import { POWER_SHIELD, type Body, type Input, type Round, type RoundEvent } from './types';

const ids = (n: number) => Array.from({ length: n }, (_, k) => `p${k + 1}`);
const shove: Input = { mx: 0, mz: 0, shove: true, dash: false };

function put(b: Body, x: number, z: number, facing = 0): void {
  Object.assign(b, { x, z, y: 0, vx: 0, vz: 0, facing, grounded: true });
}

/** A round where p1 holds a bomb that may be passed at once, everyone placed by hand. */
function holding(n: number): Round {
  const r = createRound(3, ids(n), 'bomb');
  r.bodies.forEach((b, k) => put(b, -5 + k * 2.5, -4));
  r.bodies[0].carry = true;
  r.bomb = { fuse: 300, lock: 0, wait: 0, count: 1 };
  return r;
}

describe('bomb game', () => {
  it('hands the first bomb out after a moment, to one body', () => {
    const r = createRound(3, ids(4), 'bomb');
    let given: RoundEvent | undefined;
    let ticks = 0;
    while (!given && ticks < 200) {
      given = stepRound(r, {}).find((e) => e.t === 'bombNew');
      ticks++;
    }
    expect(ticks).toBe(BOMB_FIRST_TICKS);
    expect(r.bodies.filter((b) => b.carry).length).toBe(1);
    expect(r.bomb.fuse).toBe(BOMB_FUSE_TICKS);
  });

  it('a shove by the holder passes it on in the same tick; the new holder has to wait a moment', () => {
    const r = holding(2);
    const [a, b] = r.bodies;
    put(a, 0, 0);
    put(b, 0, 1);
    const ev = stepRound(r, { p1: shove });
    expect(ev).toContainEqual({ t: 'bombPass', from: 'p1', id: 'p2' });
    expect([a.carry, b.carry]).toEqual([false, true]);
    // p2 shoves straight back: too soon.
    put(a, 0, 0);
    put(b, 0, 1, Math.PI);
    stepRound(r, { p2: shove });
    expect(b.carry).toBe(true);
    for (let t = 0; t < BOMB_LOCK_TICKS + 30; t++) {
      put(a, 0, 0);
      put(b, 0, 1, Math.PI);
      stepRound(r, {});
    }
    stepRound(r, { p2: shove });
    expect(a.carry).toBe(true);
  });

  it('goes to the nearest of several bodies hit, never to one with a shield, and only the holder passes it', () => {
    const r = holding(4);
    const [a, b, c, d] = r.bodies;
    put(a, 0, 0);
    put(b, 0.3, 1.1);
    put(c, -0.2, 0.95);
    put(d, 5, 0);
    stepRound(r, { p1: shove });
    expect(bombHolder(r)?.id).toBe('p3');

    const s = holding(2);
    put(s.bodies[0], 0, 0);
    put(s.bodies[1], 0, 1);
    s.bodies[1].power = POWER_SHIELD;
    s.bodies[1].powerLeft = 100;
    stepRound(s, { p1: shove });
    expect(bombHolder(s)?.id).toBe('p1');

    const q = holding(3);
    put(q.bodies[0], 5, 0);
    put(q.bodies[1], 0, 0);
    put(q.bodies[2], 0, 1);
    stepRound(q, { p2: shove });
    expect(bombHolder(q)?.id).toBe('p1');
  });

  it('puts the holder out, takes the floor around it, and throws only those close by', () => {
    const r = holding(4);
    const [a, near, shielded, far] = r.bodies;
    put(a, 0, 0);
    put(near, BOMB_BLAST_RADIUS - 1, 0);
    put(shielded, 0, -2);
    shielded.power = POWER_SHIELD;
    shielded.powerLeft = 100;
    put(far, 0, BOMB_BLAST_RADIUS + 2);
    r.bomb.fuse = 1;
    const ev = stepRound(r, {});
    expect(ev.filter((e) => e.t === 'boom').length).toBe(1);
    expect(a.alive).toBe(false);
    expect(near.vx).toBeGreaterThan(5);
    expect(Math.hypot(shielded.vx, shielded.vz)).toBe(0);
    expect(Math.hypot(far.vx, far.vz)).toBe(0);
    stepRound(r, {});
    for (const [x, z] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) expect(r.tiles[tileIndexAt(x, z)].state).toBe('gone');
    expect(r.tiles[tileIndexAt(2, 2)].state).toBe('solid');
  });

  it('the next bomb comes after the pause with a shorter fuse, down to a floor', () => {
    const r = holding(4);
    r.bomb.fuse = 1;
    stepRound(r, {});
    expect(bombHolder(r)).toBeUndefined();
    let ticks = 0;
    while (!bombHolder(r) && ticks < 200) {
      stepRound(r, {});
      ticks++;
    }
    expect(ticks).toBe(BOMB_GAP_TICKS);
    expect(r.bomb.fuse).toBe(fuseTicks(1));
    expect(fuseTicks(1)).toBeLessThan(fuseTicks(0));
    expect(fuseTicks(50)).toBe(BOMB_FUSE_MIN_TICKS);
  });

  it('is lost with a holder who falls, and someone else gets a new one', () => {
    const r = holding(3);
    r.bodies[0].x = 40;
    const seen: string[] = [];
    for (let t = 0; t < 200; t++) for (const e of stepRound(r, {})) seen.push(e.t);
    expect(seen).not.toContain('boom');
    expect(seen).toContain('bombNew');
    expect(r.bodies[0].alive).toBe(false);
    expect(bombHolder(r)?.alive).toBe(true);
  });

  it('makes the holder a little faster than everyone else', () => {
    const r = holding(2);
    put(r.bodies[0], -6, 0);
    put(r.bodies[1], -6, 4);
    const run = { mx: 1, mz: 0, shove: false, dash: false };
    for (let t = 0; t < 20; t++) stepRound(r, { p1: run, p2: run });
    expect(r.bodies[1].vx).toBeCloseTo(MAX_SPEED, 5);
    expect(r.bodies[0].vx).toBeGreaterThan(MAX_SPEED * 1.05);
  });

  it('a copy does not share the bomb', () => {
    const r = holding(2);
    const c = cloneRound(r);
    c.bomb.fuse = 7;
    expect(r.bomb.fuse).toBe(300);
  });

  it('bots pass it around: most rounds of six have passes and an explosion', () => {
    let passes = 0;
    let booms = 0;
    const ROUNDS = 12;
    for (let seed = 1; seed <= ROUNDS; seed++) {
      const r = createRound(seed * 7919, ids(6), 'bomb');
      const bots = r.bodies.map((b, k) => createBot(b.id, seed * 31 + k));
      while (r.phase === 'running') {
        const inputs: Record<string, Input> = {};
        r.bodies.forEach((b, k) => (inputs[b.id] = bots[k].think(r)));
        for (const e of stepRound(r, inputs)) {
          if (e.t === 'bombPass') passes++;
          if (e.t === 'boom') booms++;
        }
      }
    }
    expect(passes / ROUNDS).toBeGreaterThan(3);
    expect(booms / ROUNDS).toBeGreaterThan(1);
  });
});
