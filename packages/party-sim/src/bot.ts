import { tileCenterX, tileCenterZ, tileIndexAt } from "./arena";
import {
  ARENA_TILES,
  DT,
  MAX_SPEED,
  SHOVE_RANGE,
  SWEEP_ACC,
  SWEEP_HUB,
  SWEEP_W0,
  TILE_SIZE,
  WIND_SPEED,
} from "./constants";
import { WIND_DIRS } from "./body";
import { nextRandom } from "./rng";
import { bodyById } from "./round";
import { sweepBars } from "./rules/sweep";
import { bombThink } from "./bots/bomb";
import { brake, lineSafe } from "./bots/floor";
import { paintThink, type PaintMemo } from "./bots/paint";
import { soccerThink } from "./bots/soccer";
import { EVENT_WIND, type Body, type Input, type Round } from "./types";

export interface BotOptions {
  /** 0..1: how readily the bot shoves. */
  aggression?: number;
}

/** A computer player. Same inputs as a person: it only reads the round and answers with keys. */
export interface Bot {
  think(round: Round): Input;
}

const NO_KEYS: Input = { mx: 0, mz: 0, shove: false, dash: false };
/** Slowest and fastest decision gap, ticks: the bot looks at the floor only this often, so it reacts like a person. */
const THINK_MIN_TICKS = 5;
const THINK_SPAN_TICKS = 8;
/** A new target is at least this far, m, so the bot keeps moving: standing still loses the tile. */
const MIN_HOP = 2.2;

/** How much intact floor surrounds tile (i, j): a place with a lot of it is a place to keep running in. */
function surroundings(round: Round, i: number, j: number): number {
  let sum = 0;
  for (let dj = -2; dj <= 2; dj++) {
    for (let di = -2; di <= 2; di++) {
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= ARENA_TILES || jj >= ARENA_TILES) continue;
      const k = tileIndexAt(tileCenterX(ii), tileCenterZ(jj));
      if (k < 0) continue;
      const s = round.tiles[k].state;
      sum += s === "solid" ? 1 : s === "shaking" ? 0.2 : 0;
    }
  }
  return sum / 25;
}

/** A bot for the body `id`. `seed` makes its choices repeatable; the round's own seed is a good choice mixed with the player's place. */
export function createBot(
  id: string,
  seed: number,
  opts: BotOptions = {},
): Bot {
  const aggression = Math.min(1, Math.max(0, opts.aggression ?? 0.5));
  let rng = seed >>> 0;
  const rand = (): number => {
    const r = nextRandom(rng);
    rng = r.state;
    return r.value;
  };
  let nextThink = 0;
  let tx = 0;
  let tz = 0;
  let hasTarget = false;
  let pickedAt = 0;

  const pickTarget = (round: Round, sx: number, sz: number): void => {
    let best = -1;
    let bestScore = -Infinity;
    let nearest = -1;
    let nearestD = Infinity;
    round.tiles.forEach((t, k) => {
      if (t.state !== "solid") return;
      const cx = tileCenterX(t.i);
      const cz = tileCenterZ(t.j);
      const d = Math.hypot(cx - sx, cz - sz);
      if (!lineSafe(round, sx, sz, cx, cz)) return;
      if (d < nearestD) {
        nearestD = d;
        nearest = k;
      }
      if (d < MIN_HOP) return;
      let crowd = 0;
      for (const o of round.bodies)
        if (
          o.alive &&
          o.id !== id &&
          Math.hypot(o.x - cx, o.z - cz) < TILE_SIZE * 1.3
        )
          crowd += 0.5;
      const score =
        surroundings(round, t.i, t.j) * 3 - d * 0.12 - crowd + rand() * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    });
    const k = best >= 0 ? best : nearest;
    hasTarget = k >= 0;
    pickedAt = round.tick;
    if (hasTarget) {
      tx = tileCenterX(round.tiles[k].i);
      tz = tileCenterZ(round.tiles[k].j);
    } else {
      // Nothing reachable: make for the middle, where floor lasts longest.
      tx = 0;
      tz = 0;
      hasTarget = true;
    }
  };

  /** The bot sticks to its target until it gets there, the way gets cut off, or too long has passed; dithering costs the floor under it. */
  const targetStillGood = (
    round: Round,
    sx: number,
    sz: number,
    vx = 0,
    vz = 0,
  ): boolean => {
    if (!hasTarget) return false;
    // Already past it (the bot runs faster than it turns): that counts as arrived.
    if ((tx - sx) * vx + (tz - sz) * vz < 0) return false;
    if (Math.hypot(tx - sx, tz - sz) < 0.6) return false;
    if (round.tick - pickedAt > 45) return false;
    const k = tileIndexAt(tx, tz);
    if (k < 0 || round.tiles[k].state === "gone") return false;
    return lineSafe(round, sx, sz, tx, tz);
  };

  /** Picks someone in reach worth shoving, or null. The useful shove sends them toward the rim. */
  const tryShove = (
    round: Round,
    me: Body,
  ): { mx: number; mz: number } | null => {
    if (me.shoveCooldown !== 0) return null;
    for (const o of round.bodies) {
      if (o.id === id || !o.alive || !o.grounded) continue;
      const dx = o.x - me.x;
      const dz = o.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d > SHOVE_RANGE - 0.15 || d < 1e-6) continue;
      const ux = dx / d;
      const uz = dz / d;
      const rim = Math.hypot(o.x, o.z) || 1;
      const outward = ux * (o.x / rim) + uz * (o.z / rim);
      const chance =
        outward > 0.2 ? 0.35 + 0.55 * aggression : 0.1 * aggression;
      if (rand() < chance) return { mx: ux, mz: uz };
    }
    return null;
  };

  /** A power-up close by that is worth a detour: where it is, or null. */
  const nearbyItem = (
    round: Round,
    me: Body,
  ): { x: number; z: number } | null => {
    let best: { x: number; z: number } | null = null;
    let bestD = 4.5;
    for (const it of round.items) {
      const d = Math.hypot(it.x - me.x, it.z - me.z);
      if (d < bestD && lineSafe(round, me.x, me.z, it.x, it.z)) {
        bestD = d;
        best = it;
      }
    }
    return best && rand() < 0.65 ? best : null;
  };

  /** The star game and the sweeper game: a heading chosen every few ticks. */
  let heading: Input = NO_KEYS;
  const simpleThink = (round: Round, me: Body): Input => {
    if (round.tick >= nextThink) {
      nextThink =
        round.tick + THINK_MIN_TICKS + Math.floor(rand() * THINK_SPAN_TICKS);
      const aim = tryShove(round, me);
      if (aim) return { mx: aim.mx, mz: aim.mz, shove: true, dash: false };
      const item = round.game === "sweep" ? null : nearbyItem(round, me);
      if (item) {
        const dx = item.x - me.x;
        const dz = item.z - me.z;
        const d = Math.hypot(dx, dz) || 1;
        heading = { mx: dx / d, mz: dz / d, shove: false, dash: false };
        return heading;
      }
      heading =
        round.game === "stars"
          ? starsHeading(round, me)
          : sweepHeading(round, me);
    }
    return heading;
  };

  /** Toward the nearest star, not always the same one as the others pick. */
  const starsHeading = (round: Round, me: Body): Input => {
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (const st of round.stars) {
      const d = Math.hypot(st.x - me.x, st.z - me.z) + rand() * 1.5;
      if (d < bestD) {
        bestD = d;
        best = st;
      }
    }
    const dx = (best ? best.x : 0) - me.x;
    const dz = (best ? best.z : 0) - me.z;
    const d = Math.hypot(dx, dz);
    leg = d;
    return d < 0.3
      ? NO_KEYS
      : { mx: dx / d, mz: dz / d, shove: false, dash: false };
  };

  /** Stay out of the way of the bars: in the hub if there is room, else run ahead of the bar or toward the middle. */
  const sweepHeading = (round: Round, me: Body): Input => {
    const r = Math.hypot(me.x, me.z);
    const [bar] = sweepBars(round.tick);
    const w = SWEEP_W0 + SWEEP_ACC * round.tick * DT;
    const theta = Math.atan2(me.x, me.z);
    let threat = false;
    for (const off of [0, Math.PI]) {
      // How far in front of the bar this body is, in the direction the bar turns (0..2π).
      const ahead =
        (((theta - bar.angle - off) % (Math.PI * 2)) + Math.PI * 2) %
        (Math.PI * 2);
      if (r > SWEEP_HUB - 0.6 && ahead < w * 1.1 + 0.6) threat = true;
    }
    const inward =
      r > 1e-6 ? { mx: -me.x / r, mz: -me.z / r } : { mx: 0, mz: 0 };
    if (threat) {
      // Outrun the bar if its speed here is something the body can match; otherwise go for the hub.
      if (r * w < MAX_SPEED * 0.85)
        return {
          mx: Math.cos(theta),
          mz: -Math.sin(theta),
          shove: false,
          dash: false,
        };
      return { ...inward, shove: false, dash: false };
    }
    if (r > SWEEP_HUB - 0.9) return { ...inward, shove: false, dash: false };
    return NO_KEYS;
  };

  /** How far the bot has still to go to where it is heading (set by the thinking below, used to decide on a dash). */
  let leg = 0;
  /** A dash on a long, clear run: it adds the speed and nothing else, so only where the floor ahead is sound. */
  const withDash = (round: Round, me: Body, input: Input): Input => {
    if (
      me.dashCooldown !== 0 ||
      input.shove ||
      (input.mx === 0 && input.mz === 0) ||
      leg < 5
    )
      return input;
    if (round.tick < nextDashLook) return input;
    nextDashLook = round.tick + 10;
    const ahead = 3.6;
    if (
      !lineSafe(
        round,
        me.x,
        me.z,
        me.x + input.mx * ahead,
        me.z + input.mz * ahead,
      )
    )
      return input;
    return rand() < 0.45 ? { ...input, dash: true } : input;
  };
  let nextDashLook = 0;
  const paintMemo: PaintMemo = { target: -1 };

  /** In a wind a bot leans into it, as a person would, or it would be carried off the rim while standing still. */
  const leanIntoWind = (round: Round, input: Input): Input => {
    if (round.event.kind !== EVENT_WIND || input.shove) return input;
    const w = WIND_DIRS[round.event.dir] ?? WIND_DIRS[0];
    const k = WIND_SPEED / MAX_SPEED;
    let mx = input.mx - w[0] * k;
    let mz = input.mz - w[1] * k;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    return { ...input, mx, mz };
  };

  const inner = (round: Round): Input => {
    const me = bodyById(round, id);
    if (!me || !me.alive || !me.grounded) return NO_KEYS;
    if (round.game === "stars") {
      const out = simpleThink(round, me);
      return withDash(round, me, out);
    }
    if (
      round.game === "bomb" ||
      round.game === "paint" ||
      round.game === "soccer"
    ) {
      // Decided every few ticks like everything else, so a bot does not react faster than a person.
      let keys: Input = { ...heading, shove: false, dash: false };
      if (round.tick >= nextThink) {
        nextThink =
          round.tick + THINK_MIN_TICKS + Math.floor(rand() * THINK_SPAN_TICKS);
        keys = heading =
          round.game === "bomb"
            ? bombThink(round, me, rand)
            : round.game === "paint"
              ? paintThink(round, me, rand, paintMemo)
              : soccerThink(round, me, rand);
      }
      // An edge ahead is seen at once, though: nobody runs on over it.
      return brake(round, me, keys) ?? keys;
    }
    if (round.game !== "collapse") return simpleThink(round, me);
    let shoveAim: { mx: number; mz: number } | null = null;
    // Arriving is noticed at once; everything else is looked at only every few ticks.
    if (!targetStillGood(round, me.x, me.z, me.vx, me.vz))
      pickTarget(round, me.x, me.z);
    if (round.tick >= nextThink) {
      nextThink =
        round.tick + THINK_MIN_TICKS + Math.floor(rand() * THINK_SPAN_TICKS);
      shoveAim = tryShove(round, me);
      const item = nearbyItem(round, me);
      if (item && !shoveAim) {
        tx = item.x;
        tz = item.z;
        hasTarget = true;
        pickedAt = round.tick;
      }
    }
    if (shoveAim)
      return { mx: shoveAim.mx, mz: shoveAim.mz, shove: true, dash: false };
    if (!hasTarget) return NO_KEYS;
    const dx = tx - me.x;
    const dz = tz - me.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return NO_KEYS;
    leg = d;
    return withDash(round, me, {
      mx: dx / d,
      mz: dz / d,
      shove: false,
      dash: false,
    });
  };

  return {
    think(round: Round): Input {
      const me = bodyById(round, id);
      const out = inner(round);
      return me && me.alive && me.grounded ? leanIntoWind(round, out) : out;
    },
  };
}
