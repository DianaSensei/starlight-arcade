import { BOMB_BLAST_RADIUS, SHOVE_RANGE } from '../constants';
import { bombHolder } from '../rules/bomb';
import type { Body, Input, Round } from '../types';
import { bestHeading, DASH_ROOM, exposure, lineSafe, toward } from './floor';

/** From this far away the holder is somebody to run from, m. */
const FEAR = 6;

/** The bomb game for a bot: with the bomb, hunt the nearest body and shove; without it, keep away from whoever has it. */
export function bombThink(round: Round, me: Body, rand: () => number): Input {
  return me.carry ? hunt(round, me, rand) : flee(round, me, rand);
}

function hunt(round: Round, me: Body, rand: () => number): Input {
  let prey: Body | null = null;
  let best = Infinity;
  for (const b of round.bodies) {
    if (b === me || !b.alive || !b.grounded) continue;
    // Someone behind a hole is further than they look.
    const d = Math.hypot(b.x - me.x, b.z - me.z) + (lineSafe(round, me.x, me.z, b.x, b.z) ? 0 : 6);
    if (d < best) {
      best = d;
      prey = b;
    }
  }
  if (!prey) return toward(me, 0, 0);
  const d = Math.hypot(prey.x - me.x, prey.z - me.z);
  const aim = toward(me, prey.x, prey.z);
  if (d < SHOVE_RANGE - 0.1 && me.shoveCooldown === 0 && round.bomb.lock === 0) return { ...aim, shove: true };
  if (lineSafe(round, me.x, me.z, prey.x, prey.z)) {
    const leap = d > 2.2 && d < 5 && me.dashCooldown === 0 && lineSafe(round, me.x, me.z, me.x + aim.mx * DASH_ROOM, me.z + aim.mz * DASH_ROOM) && rand() < 0.35;
    return leap ? { ...aim, dash: true } : aim;
  }
  // No straight way there: go where the distance shrinks and the floor holds.
  const p = prey;
  const way = bestHeading(round, me, 2.2, (x, z) => -Math.hypot(p.x - x, p.z - z) - exposure(round, x, z) * 0.5);
  return way ? { ...way, shove: false, dash: false } : aim;
}

function flee(round: Round, me: Body, rand: () => number): Input {
  const holder = bombHolder(round);
  const near = holder ? Math.hypot(holder.x - me.x, holder.z - me.z) : Infinity;
  const afraid = near < FEAR;
  const way = bestHeading(round, me, 2.4, (x, z) => {
    let s = rand() * 0.8 - Math.hypot(x, z) * (afraid ? 0.05 : 0.15) - exposure(round, x, z) * 1.5;
    if (holder) s += Math.min(FEAR + 1, Math.hypot(holder.x - x, holder.z - z)) * (afraid ? 1 : 0.3);
    // Bodies in the way slow it down, and a crowd is where the bomb goes next.
    for (const b of round.bodies) if (b !== me && b.alive && Math.hypot(b.x - x, b.z - z) < 1.4) s -= 0.7;
    return s;
  });
  if (!way) return { mx: 0, mz: 0, shove: false, dash: false };
  const escape = near < BOMB_BLAST_RADIUS && me.dashCooldown === 0 && rand() < 0.3 && lineSafe(round, me.x, me.z, me.x + way.mx * DASH_ROOM, me.z + way.mz * DASH_ROOM);
  // Now and then a shove at whoever stands next to it, away from itself.
  const bully = !afraid && me.shoveCooldown === 0 && rand() < 0.15 && round.bodies.some((b) => b !== me && b.alive && Math.hypot(b.x - me.x, b.z - me.z) < SHOVE_RANGE);
  return { ...way, shove: bully, dash: escape };
}
