import { tileIndex, tileIndexAt } from '../arena';
import { PAINT_ROUND_TICKS } from '../constants';
import { random, rankByScore, respawn } from '../ops';
import { EVENT_BRUSH, EVENT_WIND, type Round } from '../types';
import type { GameRules } from './types';

/** Nobody may have this tile this tick: several want it. */
const CONTESTED = -2;

/**
 * Every tile someone stands on takes their colour; one that two stand on keeps the colour it has, so nobody wins it by
 * being later in the list. With the big brush the four tiles around are painted too, unless someone else is on them or
 * wants them as well.
 */
function paintTiles(r: Round): void {
  const claim = (into: Map<number, number>, k: number, who: number) => {
    if (k < 0 || r.tiles[k].state === 'gone') return;
    into.set(k, into.has(k) && into.get(k) !== who ? CONTESTED : who);
  };
  const under = new Map<number, number>();
  const around = new Map<number, number>();
  const brush = r.event.kind === EVENT_BRUSH;
  r.bodies.forEach((b, who) => {
    if (!b.alive || !b.grounded) return;
    const k = tileIndexAt(b.x, b.z);
    claim(under, k, who);
    if (!brush || k < 0) return;
    const { i, j } = r.tiles[k];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) claim(around, tileIndex(i + di, j + dj), who);
  });
  for (const [k, who] of around) if (!under.has(k) && who !== CONTESTED) r.tiles[k].owner = who;
  for (const [k, who] of under) if (who !== CONTESTED) r.tiles[k].owner = who;
}

function countTiles(r: Round): void {
  for (const b of r.bodies) b.score = 0;
  for (const t of r.tiles) if (t.owner >= 0) r.bodies[t.owner].score++;
}

/** "Chiếm ô": run over tiles to make them yours, most tiles after a minute wins. Falling costs half of them. */
export const paint: GameRules = {
  events: [EVENT_WIND, EVENT_BRUSH],
  limitTicks: PAINT_ROUND_TICKS,
  clock: PAINT_ROUND_TICKS,
  play(r) {
    paintTiles(r);
    countTiles(r);
  },
  fell(r, b, ctx) {
    const who = r.bodies.indexOf(b);
    const mine = r.tiles.filter((t) => t.owner === who);
    for (let lose = Math.floor(mine.length / 2); lose > 0; lose--) mine.splice(Math.floor(random(r) * mine.length), 1)[0].owner = -1;
    countTiles(r);
    respawn(r, b);
    ctx.events.push({ t: 'respawn', id: b.id });
    return true;
  },
  over: () => false,
  rank: rankByScore,
};
