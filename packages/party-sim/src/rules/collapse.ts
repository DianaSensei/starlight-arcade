import { tileIndexAt } from '../arena';
import { FORCE_INTERVAL_TICKS, FORCE_START_TICKS, ROUND_LIMIT_TICKS, TILE_DWELL_TICKS } from '../constants';
import { finalDuel, forceCollapse, lastOneStanding, rankBySurvival, startShake } from '../ops';
import { EVENT_QUAKE, EVENT_WIND } from '../types';
import type { GameRules } from './types';

/** "Sàn sụp": a tile someone lingers on falls, last one standing wins. */
export const collapse: GameRules = {
  events: [EVENT_WIND, EVENT_QUAKE],
  limitTicks: ROUND_LIMIT_TICKS,
  floor(r, ctx) {
    const occupied = new Set<number>();
    for (const b of r.bodies) {
      if (!b.alive || !b.grounded) continue;
      const k = tileIndexAt(b.x, b.z);
      if (k >= 0) occupied.add(k);
    }
    r.tiles.forEach((t, k) => {
      if (t.state !== 'solid') return;
      if (occupied.has(k)) {
        t.dwell++;
        if (t.dwell >= TILE_DWELL_TICKS) startShake(r, k, ctx.events);
      } else if (t.dwell > 0) t.dwell--;
    });
    if (r.tick >= FORCE_START_TICKS && (r.tick - FORCE_START_TICKS) % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, ctx.events);
    else if (finalDuel(r) && r.tick % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, ctx.events);
  },
  over: lastOneStanding,
  rank: rankBySurvival,
};
