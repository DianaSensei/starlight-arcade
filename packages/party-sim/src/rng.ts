/**
 * Seeded randomness for the party rules. The generator state is one uint32 kept in the round, so a round can be
 * copied or replayed from its seed alone. Never reach for Math.random in this package.
 */

/** Advances `state` one step (mulberry32) and returns the new state and a float in [0, 1). */
export function nextRandom(state: number): { state: number; value: number } {
  const a = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { state: a, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}
