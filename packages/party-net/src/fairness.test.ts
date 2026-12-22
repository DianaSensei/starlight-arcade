import { describe, expect, it } from 'vitest';
import { Harness, type Script } from './harness';

/** One link per ping class. latency is one way, so the round trip is twice that. */
const LINKS = {
  low: { latencyMs: 10, jitterMs: 2 }, // ~20 ms round trip
  mid: { latencyMs: 50, jitterMs: 8 }, // ~100 ms
  high: { latencyMs: 100, jitterMs: 15 }, // ~200 ms
  veryHigh: { latencyMs: 200, jitterMs: 30 }, // ~400 ms
} as const;

/** The target runs in a circle, never stopping: the hardest thing to hit from an old picture. */
const circleScript: Script = ({ ms }) => {
  // Back and forth along a line, turning every ~1.2 s: a target that can be caught but never stands still.
  const dir = Math.sin(ms * 0.0026) >= 0 ? 1 : -1;
  return { mx: dir, mz: 0.3 * Math.cos(ms * 0.0013), shove: false };
};

/** Chases whoever else it sees and shoves as soon as that body looks close enough ON ITS OWN SCREEN. */
const chaserScript: Script = ({ client }) => {
  const view = client.view();
  const me = view.bodies.find((b) => b.mine);
  const other = view.bodies.find((b) => !b.mine);
  if (!me || !other) return { mx: 0, mz: 0, shove: false };
  const dx = other.x - me.x;
  const dz = other.z - me.z;
  const d = Math.hypot(dx, dz) || 1;
  return { mx: dx / d, mz: dz / d, shove: d < 1.0 };
};

/** Plays one long round with the floor pinned and everyone kept on it; returns how many of the chaser's shoves landed. */
function measure(chaserLink: { latencyMs: number; jitterMs: number }, lagComp: boolean, seed: number) {
  const h = new Harness({ seed, lagComp });
  const chaser = h.addClient('Chaser', chaserLink, chaserScript);
  const target = h.addClient('Target', LINKS.low, circleScript);
  h.run(500);
  for (const s of h.slots) s.client.setReady(true);
  expect(h.runUntil(() => h.room.phase === 'playing', 20_000)).toBe(true);
  let shoves = 0;
  let hits = 0;
  for (let t = 0; t < 90_000; t += 10) {
    h.run(10);
    const r = h.room.round!;
    for (const tile of r.tiles) {
      tile.state = 'solid';
      tile.timer = 0;
      tile.dwell = 0;
    }
    // Keep bodies on the floor: a shove can send one over the rim.
    for (const b of r.bodies) {
      if (Math.hypot(b.x, b.z) > 5) {
        b.x *= 0.5;
        b.z *= 0.5;
        b.vx = b.vz = 0;
      }
    }
    const chaserId = chaser.client.view().bodies.find((b) => b.mine)?.id;
    for (const e of target.client.takeEvents()) {
      if (e.t === 'shove' && e.id === chaserId) {
        shoves++;
        if (e.hit.length > 0) hits++;
      }
    }
  }
  return { shoves, hits, rate: shoves ? hits / shoves : 0 };
}

/** Matches per rate. Five were too few: the rate at 400 ms swung between 0.39 and 0.51 from one set of seeds to the next. */
const MATCHES = 16;
const known = new Map<string, number>();

/** Hit rate of a chaser on a link, over a set of seeded matches (each measured once, then remembered). */
function rate(name: keyof typeof LINKS, lagComp: boolean): number {
  const key = `${name} ${lagComp}`;
  const before = known.get(key);
  if (before !== undefined) return before;
  let shoves = 0;
  let hits = 0;
  for (let seed = 1; seed <= MATCHES; seed++) {
    const r = measure(LINKS[name], lagComp, seed);
    shoves += r.shoves;
    hits += r.hits;
  }
  expect(shoves).toBeGreaterThan(MATCHES * 30); // enough shoves for the ratio to mean something
  known.set(key, hits / shoves);
  return hits / shoves;
}

describe('ping fairness of shoves', () => {
  // Measured over 40 matches (hit rate of a chaser shoving a back-and-forth target): 20 ms 0.94, 200 ms 0.71, 400 ms 0.45,
  // and 0.36 at 400 ms without compensation. The compensation window is kept short (100 ms) on purpose: a high ping player
  // is helped a little, but the player being shoved does not get hit by things they already dodged on their own screen.
  it('a 20 ms player is the reference', () => {
    expect(rate('low', true)).toBeGreaterThan(0.9);
  }, 120_000);

  for (const [name, minRatio] of [
    ['mid', 0.9], // ~100 ms round trip: practically the same as the reference
    ['high', 0.7], // ~200 ms: within 30%
    ['veryHigh', 0.45], // ~400 ms: the compensation window (LAG_COMP_MAX_TICKS) is spent; the gap may reach half
  ] as const) {
    it(`with lag compensation a ${name} ping player lands at least ${Math.round(minRatio * 100)}% of the reference rate`, () => {
      expect(rate(name, true) / rate('low', true)).toBeGreaterThanOrEqual(minRatio);
    }, 120_000);
  }

  it('lag compensation helps every high ping player over not having it', () => {
    // At 400 ms the window covers only a part of the delay, so the gain is smaller there.
    for (const [name, gain] of [['mid', 0.1], ['high', 0.1], ['veryHigh', 0.05]] as const) {
      expect(rate(name, true)).toBeGreaterThan(rate(name, false) + gain);
    }
  }, 240_000);
});
