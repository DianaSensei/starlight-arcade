import { tileCenterX, tileCenterZ, tileIndexAt } from '../arena';
import { SHOVE_RANGE } from '../constants';
import type { Body, Input, Round } from '../types';
import { DASH_ROOM, exposure, lineSafe, toward } from './floor';

/** What a bot keeps in mind between decisions: the tile it is running to. */
export interface PaintMemo {
  target: number;
}

/** The paint game for a bot: run to a tile that is not its own, by a way that paints others too; shove whoever is near a rim. */
export function paintThink(round: Round, me: Body, rand: () => number, memo: PaintMemo): Input {
  const who = round.bodies.indexOf(me);
  if (me.shoveCooldown === 0 && rand() < 0.5) {
    for (const o of round.bodies) {
      const d = Math.hypot(o.x - me.x, o.z - me.z);
      if (o === me || !o.alive || !o.grounded || d > SHOVE_RANGE - 0.1 || d < 1e-6) continue;
      // Only a shove that sends them somewhere open is worth stopping for.
      if (exposure(round, o.x + ((o.x - me.x) / d) * 1.8, o.z + ((o.z - me.z) / d) * 1.8) > 2) return { mx: (o.x - me.x) / d, mz: (o.z - me.z) / d, shove: true, dash: false };
    }
  }
  const old = memo.target >= 0 ? round.tiles[memo.target] : undefined;
  const keep = old && old.owner !== who && lineSafe(round, me.x, me.z, tileCenterX(old.i), tileCenterZ(old.j));
  if (!keep || rand() < 0.15) {
    let best = -Infinity;
    memo.target = -1;
    round.tiles.forEach((t, k) => {
      if (t.state !== 'solid' || t.owner === who) return;
      const x = tileCenterX(t.i);
      const z = tileCenterZ(t.j);
      if (!lineSafe(round, me.x, me.z, x, z)) return;
      const d = Math.hypot(x - me.x, z - me.z);
      let gain = 0;
      for (let s = 1; s * 1.5 < d; s++) {
        const m = tileIndexAt(me.x + ((x - me.x) / d) * s * 1.5, me.z + ((z - me.z) / d) * s * 1.5);
        if (m >= 0 && round.tiles[m].owner !== who) gain += 0.7;
      }
      const score = gain - d * 0.45 - exposure(round, x, z) * 0.35 + rand() * 0.8;
      if (score > best) {
        best = score;
        memo.target = k;
      }
    });
  }
  if (memo.target < 0) return toward(me, 0, 0);
  const t = round.tiles[memo.target];
  const go = toward(me, tileCenterX(t.i), tileCenterZ(t.j));
  const far = Math.hypot(tileCenterX(t.i) - me.x, tileCenterZ(t.j) - me.z) > 4;
  const dash = far && me.dashCooldown === 0 && rand() < 0.3 && lineSafe(round, me.x, me.z, me.x + go.mx * DASH_ROOM, me.z + go.mz * DASH_ROOM);
  return { ...go, dash };
}
