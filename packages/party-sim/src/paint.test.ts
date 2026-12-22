import { describe, expect, it } from 'vitest';
import { tileCenterX, tileCenterZ, tileIndexAt } from './arena';
import { createBot } from './bot';
import { PAINT_ROUND_TICKS } from './constants';
import { createRound, stepRound } from './round';
import { EVENT_BRUSH, type Body, type Input, type Round } from './types';

const ids = (n: number) => Array.from({ length: n }, (_, k) => `p${k + 1}`);

function put(b: Body, x: number, z: number): void {
  Object.assign(b, { x, z, y: 0, vx: 0, vz: 0, grounded: true });
}
const at = (r: Round, x: number, z: number) => r.tiles[tileIndexAt(x, z)];
const owned = (r: Round, who: number) => r.tiles.filter((t) => t.owner === who).length;

describe('paint game', () => {
  it('starts with nobody owning anything', () => {
    expect(createRound(3, ids(3), 'paint').tiles.every((t) => t.owner === -1)).toBe(true);
  });

  it('a tile takes the colour of whoever stands on it, even from someone else, and the score is the count', () => {
    const r = createRound(3, ids(2), 'paint');
    const [a, b] = r.bodies;
    put(a, 0, 0);
    put(b, 6, 0);
    stepRound(r, {});
    expect(at(r, 0, 0).owner).toBe(0);
    expect(at(r, 6, 0).owner).toBe(1);
    put(a, 4, 0);
    put(b, 0, 0);
    stepRound(r, {});
    expect(at(r, 0, 0).owner).toBe(1);
    expect(r.bodies.map((o) => o.score)).toEqual([1, 2]);
  });

  it('a tile two stand on keeps the colour it has', () => {
    const r = createRound(3, ids(3), 'paint');
    const [a, b, c] = r.bodies;
    put(c, 0, 0);
    put(a, 6, 0);
    put(b, -6, 0);
    stepRound(r, {});
    put(c, 0, 6);
    put(a, -0.5, 0);
    put(b, 0.5, 0);
    stepRound(r, {});
    expect(at(r, 0, 0).owner).toBe(2);
  });

  it('the big brush paints the tiles around too, but not under someone else', () => {
    const r = createRound(3, ids(2), 'paint');
    const [a, b] = r.bodies;
    r.event = { kind: EVENT_BRUSH, left: 50, dir: 0 };
    put(a, 0, 0);
    put(b, 2, 0);
    stepRound(r, {});
    for (const [x, z] of [[0, 0], [-2, 0], [0, 2], [0, -2]]) expect(at(r, x, z).owner).toBe(0);
    expect(at(r, 2, 0).owner).toBe(1);
  });

  it('falling gives up half of the tiles and puts the body back', () => {
    const r = createRound(3, ids(2), 'paint');
    const [a, b] = r.bodies;
    put(b, 6, 0);
    r.tiles.slice(0, 11).forEach((t) => (t.owner = 0));
    a.x = 40;
    a.grounded = false;
    let back = false;
    for (let t = 0; t < 200 && !back; t++) back = stepRound(r, {}).some((e) => e.t === 'respawn' && e.id === 'p1');
    expect(back).toBe(true);
    expect(owned(r, 0)).toBe(6);
    expect(a.score).toBe(6);
    expect(a.alive).toBe(true);
  });

  it('the floor stays whole, and the round ends on the clock with most tiles first', () => {
    const r = createRound(5, ids(4), 'paint');
    const bots = r.bodies.map((b, k) => createBot(b.id, 77 + k));
    while (r.phase === 'running') {
      const inputs: Record<string, Input> = {};
      r.bodies.forEach((b, k) => (inputs[b.id] = bots[k].think(r)));
      stepRound(r, inputs);
      r.bodies.forEach((b, k) => expect(b.score).toBe(owned(r, k)));
    }
    expect(r.tick).toBe(PAINT_ROUND_TICKS);
    expect(r.tiles.every((t) => t.state === 'solid')).toBe(true);
    const most = Math.max(...r.bodies.map((b) => b.score));
    expect(most).toBeGreaterThan(8);
    expect(r.bodies.find((b) => b.id === r.placements[0].id)!.score).toBe(most);
  });

  it('never paints a hole of the map', () => {
    const r = createRound(5, ids(2), 'paint', 'donut');
    r.event = { kind: EVENT_BRUSH, left: 50, dir: 0 };
    put(r.bodies[0], tileCenterX(6), tileCenterZ(4));
    stepRound(r, {});
    expect(r.tiles.filter((t) => t.state === 'gone').every((t) => t.owner === -1)).toBe(true);
  });
});
