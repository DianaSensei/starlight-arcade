import { BODY_RADIUS, DT, FORCE_INTERVAL_TICKS, SWEEP_ACC, SWEEP_FORCE_INTERVAL_TICKS, SWEEP_FORCE_START_TICKS, SWEEP_HALF_WIDTH, SWEEP_HUB, SWEEP_KNOCK, SWEEP_REACH, SWEEP_ROUND_LIMIT_TICKS, SWEEP_W0 } from '../constants';
import { finalDuel, forceCollapse, lastOneStanding, rankBySurvival } from '../ops';
import { EVENT_QUAKE, EVENT_WIND, POWER_SHIELD, type Round } from '../types';
import type { GameRules } from './types';

/** The two bars of the sweeper game at round tick `tick`: where each starts and ends, and the angle they point at (0 = +z, growing toward +x). */
export function sweepBars(tick: number): { x0: number; z0: number; x1: number; z1: number; angle: number }[] {
  const t = tick * DT;
  const base = SWEEP_W0 * t + 0.5 * SWEEP_ACC * t * t;
  return [0, Math.PI].map((off) => {
    const a = base + off;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    return { x0: SWEEP_HUB * sx, z0: SWEEP_HUB * cz, x1: SWEEP_REACH * sx, z1: SWEEP_REACH * cz, angle: a };
  });
}

/** Throws bodies a bar touches away from it. */
function knockBySweepers(r: Round): void {
  const reach = BODY_RADIUS + SWEEP_HALF_WIDTH;
  for (const bar of sweepBars(r.tick)) {
    const dx = bar.x1 - bar.x0;
    const dz = bar.z1 - bar.z0;
    const len2 = dx * dx + dz * dz;
    for (const b of r.bodies) {
      if (!b.alive || !b.grounded || b.power === POWER_SHIELD) continue;
      const f = Math.max(0, Math.min(1, ((b.x - bar.x0) * dx + (b.z - bar.z0) * dz) / len2));
      const px = bar.x0 + dx * f;
      const pz = bar.z0 + dz * f;
      const ox = b.x - px;
      const oz = b.z - pz;
      const d = Math.hypot(ox, oz);
      if (d >= reach) continue;
      // Away from the bar; exactly on it: the way the bar is turning.
      const nx = d > 1e-6 ? ox / d : Math.cos(bar.angle);
      const nz = d > 1e-6 ? oz / d : -Math.sin(bar.angle);
      const vn = b.vx * nx + b.vz * nz;
      if (vn < SWEEP_KNOCK) {
        b.vx += (SWEEP_KNOCK - vn) * nx;
        b.vz += (SWEEP_KNOCK - vn) * nz;
      }
    }
  }
}

/** "Thanh quét": two bars turn ever faster, the floor goes from the rim, last one standing wins. */
export const sweep: GameRules = {
  events: [EVENT_WIND, EVENT_QUAKE],
  limitTicks: SWEEP_ROUND_LIMIT_TICKS,
  beforeMove: (r) => knockBySweepers(r),
  floor(r, ctx) {
    if (r.tick >= SWEEP_FORCE_START_TICKS && (r.tick - SWEEP_FORCE_START_TICKS) % SWEEP_FORCE_INTERVAL_TICKS === 0) forceCollapse(r, ctx.events);
    else if (finalDuel(r) && r.tick % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, ctx.events);
  },
  over: lastOneStanding,
  rank: rankBySurvival,
};
