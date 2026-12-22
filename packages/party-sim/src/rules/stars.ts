import { tileCenterX, tileCenterZ } from '../arena';
import { GOLD_STAR_VALUE, STAR_MAX, STAR_PICK_RADIUS, STAR_SPAWN_TICKS, STAR_START, STARS_ROUND_TICKS } from '../constants';
import { random, rankByScore, respawn } from '../ops';
import { EVENT_GOLD, EVENT_WIND, type Round, type RoundEvent } from '../types';
import type { GameRules } from './types';

/** Puts a star on a random solid tile that has no star yet. */
function spawnStar(r: Round): void {
  const free: number[] = [];
  r.tiles.forEach((t, k) => {
    if (t.state !== 'solid') return;
    const x = tileCenterX(t.i);
    const z = tileCenterZ(t.j);
    if (!r.stars.some((s) => s.x === x && s.z === z)) free.push(k);
  });
  if (free.length === 0) return;
  const t = r.tiles[free[Math.floor(random(r) * free.length)]];
  r.stars.push({ x: tileCenterX(t.i), z: tileCenterZ(t.j) });
}

/** Picking stars up, and new ones appearing. */
function starsRules(r: Round, events: RoundEvent[]): void {
  for (const b of r.bodies) {
    if (!b.alive || !b.grounded) continue;
    for (let k = r.stars.length - 1; k >= 0; k--) {
      const s = r.stars[k];
      if (Math.hypot(s.x - b.x, s.z - b.z) > STAR_PICK_RADIUS) continue;
      r.stars.splice(k, 1);
      b.score += r.event.kind === EVENT_GOLD ? GOLD_STAR_VALUE : 1;
      events.push({ t: 'star', id: b.id, x: s.x, z: s.z });
    }
  }
  if (r.tick % STAR_SPAWN_TICKS === 0 && r.stars.length < STAR_MAX) spawnStar(r);
}

/** "Tranh sao": most stars after a minute. Falling costs half of them and puts you back on your own spot. */
export const stars: GameRules = {
  events: [EVENT_WIND, EVENT_GOLD],
  limitTicks: STARS_ROUND_TICKS,
  clock: STARS_ROUND_TICKS,
  setup(r) {
    for (let k = 0; k < STAR_START; k++) spawnStar(r);
  },
  play: (r, ctx) => starsRules(r, ctx.events),
  fell(r, b, ctx) {
    b.score = Math.floor(b.score / 2);
    respawn(r, b);
    ctx.events.push({ t: 'respawn', id: b.id });
    return true;
  },
  over: () => false,
  rank: rankByScore,
};
