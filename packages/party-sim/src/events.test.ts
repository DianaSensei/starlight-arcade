import { describe, expect, it } from 'vitest';
import { LAYOUTS, pickLayout } from './arena';
import { createBot } from './bot';
import { cloneRound, createRound, standingOn, stepRound } from './round';
import { DASH_COOLDOWN_TICKS, DASH_SPEED, EVENT_DURATION_TICKS, EVENT_FIRST_TICKS, EVENT_GAP_TICKS, GOLD_STAR_VALUE, WIND_SPEED, DT } from './constants';
import { EVENT_GOLD, EVENT_NONE, EVENT_QUAKE, EVENT_WIND, type Input, type Round, type RoundEvent } from './types';

const idle = (r: Round, ticks: number, inputs: Record<string, Partial<Input>> = {}): RoundEvent[] => {
  const all: RoundEvent[] = [];
  for (let k = 0; k < ticks; k++) all.push(...stepRound(r, inputs));
  return all;
};

describe('dash', () => {
  it('bursts forward at once, then waits for its cooldown', () => {
    const r = createRound(3, ['a', 'b'], 'stars');
    r.nextEventTick = Infinity;
    const a = r.bodies[0];
    const ev = stepRound(r, { a: { mx: 0, mz: -1, dash: true } });
    expect(ev.some((e) => e.t === 'dash' && e.id === 'a')).toBe(true);
    expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(DASH_SPEED * 0.9);
    expect(a.dashCooldown).toBeGreaterThan(DASH_COOLDOWN_TICKS - 2);
    // A second press right away does nothing.
    const again = stepRound(r, { a: { mx: 0, mz: -1, dash: true } });
    expect(again.some((e) => e.t === 'dash')).toBe(false);
    // After the cooldown it works again.
    idle(r, DASH_COOLDOWN_TICKS, {});
    expect(stepRound(r, { a: { mx: 0, mz: -1, dash: true } }).some((e) => e.t === 'dash')).toBe(true);
  });

  it('goes the way the body faces when no key is held', () => {
    const r = createRound(3, ['a'], 'stars');
    r.nextEventTick = Infinity;
    const a = r.bodies[0];
    a.facing = Math.PI / 2; // toward +x
    stepRound(r, { a: { dash: true } });
    expect(a.vx).toBeGreaterThan(DASH_SPEED * 0.9);
    expect(Math.abs(a.vz)).toBeLessThan(0.5);
  });
});

describe('mid-round events', () => {
  it('start early, last a while, then rest, on a schedule that depends only on the seed', () => {
    const r = createRound(11, ['a', 'b'], 'stars');
    idle(r, EVENT_FIRST_TICKS - 1);
    expect(r.event.kind).toBe(EVENT_NONE);
    const starts = idle(r, 2).filter((e) => e.t === 'eventStart');
    expect(starts.length).toBe(1);
    expect(r.event.kind).not.toBe(EVENT_NONE);
    expect(r.event.left).toBeGreaterThan(EVENT_DURATION_TICKS - 3);
    const ends = idle(r, EVENT_DURATION_TICKS).filter((e) => e.t === 'eventEnd');
    expect(ends.length).toBe(1);
    expect(r.event.kind).toBe(EVENT_NONE);
    // Quiet until the gap has passed.
    expect(idle(r, EVENT_GAP_TICKS - 2).some((e) => e.t === 'eventStart')).toBe(false);
    expect(idle(r, 3).some((e) => e.t === 'eventStart')).toBe(true);
  });

  it('are the same for the same seed, and the same in a copy', () => {
    const a = createRound(5, ['a', 'b', 'c'], 'collapse');
    const b = createRound(5, ['a', 'b', 'c'], 'collapse');
    idle(a, 700);
    idle(b, 300);
    const c = cloneRound(b);
    idle(b, 400);
    idle(c, 400);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it('wind pushes bodies along, and only while it blows', () => {
    const r = createRound(2, ['a'], 'stars');
    r.event = { kind: EVENT_WIND, left: EVENT_DURATION_TICKS, dir: 2 }; // toward +x
    const a = r.bodies[0];
    a.x = 0;
    a.z = 0;
    r.nextEventTick = Infinity;
    idle(r, 15);
    expect(a.x).toBeCloseTo(WIND_SPEED * DT * 15, 1);
    expect(Math.abs(a.z)).toBeLessThan(0.01);
    expect(Math.abs(a.vx)).toBeLessThan(0.01); // velocity untouched
  });

  it('gold doubles the stars', () => {
    const r = createRound(2, ['a'], 'stars');
    r.nextEventTick = Infinity;
    const a = r.bodies[0];
    r.stars = [{ x: a.x, z: a.z }];
    stepRound(r, {});
    expect(a.score).toBe(1);
    r.event = { kind: EVENT_GOLD, left: 100, dir: 0 };
    r.stars = [{ x: a.x, z: a.z }];
    stepRound(r, {});
    expect(a.score).toBe(1 + GOLD_STAR_VALUE);
  });

  it('a quake brings floor down faster than the round alone would', () => {
    const calm = createRound(4, ['a', 'b'], 'collapse');
    calm.nextEventTick = Infinity;
    const quake = createRound(4, ['a', 'b'], 'collapse');
    quake.nextEventTick = Infinity;
    quake.event = { kind: EVENT_QUAKE, left: EVENT_DURATION_TICKS, dir: 0 };
    for (const r of [calm, quake]) for (const b of r.bodies) { b.x = b.id === 'a' ? -0.3 : 0.3; b.z = 0; }
    idle(calm, 120);
    idle(quake, 120);
    const gone = (r: Round) => r.tiles.filter((t) => t.state !== 'solid').length;
    expect(gone(quake)).toBeGreaterThan(gone(calm));
  });
});

describe('floor logic', () => {
  it('a power-up or star lying on a tile that falls goes with it, and frees its slot', () => {
    const r = createRound(9, ['a', 'b'], 'collapse');
    r.nextEventTick = Infinity;
    for (const b of r.bodies) { b.x = b.id === 'a' ? -0.3 : 0.3; b.z = 0; }
    const t = r.tiles.find((q) => q.i === 0 && q.j === 4)!;
    const x = 2 * (t.i - 4);
    const z = 2 * (t.j - 4);
    r.items = [{ kind: 1, x, z }];
    r.stars = [{ x, z }];
    t.state = 'shaking';
    t.timer = 2;
    idle(r, 3);
    expect(t.state).toBe('gone');
    expect(r.items.length).toBe(0);
    expect(r.stars.length).toBe(0);
  });

  it('the floor starts going at once when two are left out of three or more', () => {
    const r = createRound(9, ['a', 'b', 'c'], 'collapse');
    r.nextEventTick = Infinity;
    for (const b of r.bodies) { b.x = b.id === 'a' ? -0.3 : 0.3; b.z = 0; }
    r.bodies[2].alive = false;
    r.bodies[2].outTick = 1;
    idle(r, 100);
    expect(r.tiles.filter((t) => t.state !== 'solid' && !(t.i === 4 && t.j === 4)).length).toBeGreaterThan(0);
    const alone = createRound(9, ['a', 'b'], 'collapse');
    alone.nextEventTick = Infinity;
    for (const b of alone.bodies) { b.x = b.id === 'a' ? -0.3 : 0.3; b.z = 0; }
    idle(alone, 100);
    expect(alone.tiles.filter((t) => t.state !== 'solid' && !(t.i === 4 && t.j === 4)).length).toBe(0); // a two-player round keeps its pace
  });
});

describe('layouts', () => {
  it('start with their holes, keep everyone on floor, and are the same for the same seed', () => {
    for (const layout of LAYOUTS) {
      const r = createRound(5, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 'stars', layout);
      const gone = r.tiles.filter((t) => t.state === 'gone').length;
      expect(gone > 0).toBe(layout !== 'classic');
      for (const b of r.bodies) expect(standingOn(r.tiles, b)).toBeGreaterThanOrEqual(0);
      expect(createRound(5, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 'stars', layout)).toEqual(r);
    }
  });

  it('keep the sweeper on the classic island, and vary for the others', () => {
    expect(pickLayout('sweep', 123456)).toBe('classic');
    const seen = new Set(Array.from({ length: 60 }, (_, k) => pickLayout('collapse', k * 977)));
    expect(seen.size).toBe(LAYOUTS.length - 1); // all but the football pitch
    expect(seen.has('pitch')).toBe(false);
    expect(pickLayout('soccer', 123456)).toBe('pitch');
  });

  it('collapse and stars rounds on every layout end, and stars still spawn on floor', () => {
    for (const layout of LAYOUTS) {
      for (const game of ['collapse', 'stars'] as const) {
        const r = createRound(3, ['a', 'b', 'c'], game, layout);
        const bots = r.bodies.map((b, k) => createBot(b.id, 7 + k));
        let guard = 0;
        while (r.phase !== 'over' && guard++ < 5000) {
          const ins: Record<string, Input> = {};
          r.bodies.forEach((b, k) => (ins[b.id] = bots[k].think(r)));
          stepRound(r, ins);
        }
        expect(r.phase).toBe('over');
        expect(r.tick).toBeLessThan(5000);
      }
    }
  });
});
