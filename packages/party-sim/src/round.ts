import { buildTiles, floorKind, isHole, tileCenterX, tileCenterZ, tileIndexAt, type Floor, type Layout } from './arena';
import { sanitizeInput, steerBody, tryDash, WIND_DIRS, wrapAngle } from './body';
import {
  BODY_RADIUS,
  BODY_RESTITUTION,
  DT,
  ELIMINATION_Y,
  EVENT_DURATION_TICKS,
  EVENT_FIRST_TICKS,
  EVENT_GAP_TICKS,
  GRAVITY,
  ITEM_FIRST_TICKS,
  ITEM_MAX,
  ITEM_PICK_RADIUS,
  ITEM_SPAWN_TICKS,
  MAX_PLAYERS,
  MIGHTY_COOLDOWN_FACTOR,
  MIGHTY_IMPULSE_FACTOR,
  MIGHTY_POWER_TICKS,
  MIGHTY_RANGE_FACTOR,
  MIN_PLAYERS,
  PAD_MIN_SPEED,
  PAD_SPEED,
  QUAKE_INTERVAL_TICKS,
  SHIELD_POWER_TICKS,
  SHOVE_COOLDOWN_TICKS,
  SHOVE_HALF_ANGLE,
  SHOVE_IMPULSE,
  SHOVE_RANGE,
  SPEED_POWER_TICKS,
  WIND_SPEED,
} from './constants';
import { forceCollapse, random, spawnPoint } from './ops';
import { RULES } from './rules';
import type { TickContext } from './rules/types';
import { EVENT_NONE, EVENT_QUAKE, EVENT_WIND, NO_INPUT, POWER_COUNT, POWER_MIGHTY, POWER_NONE, POWER_SHIELD, POWER_SPEED, TILE_PAD, TILE_PLAIN, type Body, type GameId, type Input, type Round, type RoundEvent, type Tile } from './types';

export interface StepOptions {
  /** Where `shooter` saw `target` when it shoved (lag compensation). Undefined: use where the target is. */
  targetPose?: (shooter: string, target: string) => { x: number; z: number } | undefined;
}

/** A new round: bodies on a ring, facing the middle, in the order of `ids`. `seed` is the only randomness. */
export function createRound(seed: number, ids: readonly string[], game: GameId = 'collapse', layout: Layout = 'classic', floor: Floor = 'plain'): Round {
  if (ids.length < MIN_PLAYERS || ids.length > MAX_PLAYERS) throw new Error(`a round needs ${MIN_PLAYERS}..${MAX_PLAYERS} players`);
  if (new Set(ids).size !== ids.length) throw new Error('player ids must be unique');
  const n = ids.length;
  const tiles = buildTiles();
  for (const t of tiles) {
    if (isHole(layout, t.i, t.j)) t.state = 'gone';
    t.kind = floorKind(floor, t.i, t.j);
  }
  const bodies: Body[] = ids.map((id, k) => {
    const [x, z] = spawnPoint(tiles, (Math.PI * 2 * k) / n);
    return { id, x, y: 0, z, vx: 0, vy: 0, vz: 0, facing: Math.atan2(-x, -z), alive: true, grounded: true, shoveCooldown: 0, dashCooldown: 0, outTick: -1, score: 0, power: POWER_NONE, powerLeft: 0, carry: false, team: -1 };
  });
  const r: Round = { game, seed: seed >>> 0, rngState: seed >>> 0, tick: 0, phase: 'running', bodies, tiles, stars: [], items: [], placements: [], startCount: n, event: { kind: EVENT_NONE, left: 0, dir: 0 }, nextEventTick: EVENT_FIRST_TICKS, layout, floor, bomb: { fuse: 0, lock: 0, wait: 0, count: 0 }, match: null };
  RULES[game].setup?.(r);
  return r;
}

/** A copy that shares nothing with `r`. */
export function cloneRound(r: Round): Round {
  return {
    ...r,
    bodies: r.bodies.map((b) => ({ ...b })),
    tiles: r.tiles.map((t) => ({ ...t })),
    stars: r.stars.map((t) => ({ ...t })),
    items: r.items.map((t) => ({ ...t })),
    placements: r.placements.map((p) => ({ ...p })),
    event: { ...r.event },
    bomb: { ...r.bomb },
    match: r.match && { ...r.match, ball: { ...r.match.ball }, goals: [...r.match.goals], touch: [...r.match.touch] },
  };
}

/** The body with this id, or undefined. */
export function bodyById(r: Round, id: string): Body | undefined {
  return r.bodies.find((b) => b.id === id);
}

/** Puts a power-up on a random solid tile that has nothing on it yet. */
function spawnItem(r: Round): void {
  const free: number[] = [];
  r.tiles.forEach((t, k) => {
    if (t.state !== 'solid') return;
    const x = tileCenterX(t.i);
    const z = tileCenterZ(t.j);
    if (!r.stars.some((s) => s.x === x && s.z === z) && !r.items.some((s) => s.x === x && s.z === z)) free.push(k);
  });
  if (free.length === 0) return;
  const t = r.tiles[free[Math.floor(random(r) * free.length)]];
  const kind = 1 + Math.floor(random(r) * POWER_COUNT);
  r.items.push({ kind, x: tileCenterX(t.i), z: tileCenterZ(t.j) });
}

const POWER_TICKS: Record<number, number> = { [POWER_SPEED]: SPEED_POWER_TICKS, [POWER_SHIELD]: SHIELD_POWER_TICKS, [POWER_MIGHTY]: MIGHTY_POWER_TICKS };

/** Picking power-ups up, wearing them out, and new ones appearing. */
function itemRules(r: Round, events: RoundEvent[]): void {
  for (const b of r.bodies) {
    if (!b.alive) continue;
    if (b.powerLeft > 0 && --b.powerLeft === 0) {
      b.power = POWER_NONE;
      events.push({ t: 'powerEnd', id: b.id });
    }
    if (!b.grounded) continue;
    for (let k = r.items.length - 1; k >= 0; k--) {
      const it = r.items[k];
      if (Math.hypot(it.x - b.x, it.z - b.z) > ITEM_PICK_RADIUS) continue;
      r.items.splice(k, 1);
      b.power = it.kind;
      b.powerLeft = POWER_TICKS[it.kind] ?? 0;
      events.push({ t: 'pickup', id: b.id, kind: it.kind });
      break;
    }
  }
  if (r.tick >= ITEM_FIRST_TICKS && (r.tick - ITEM_FIRST_TICKS) % ITEM_SPAWN_TICKS === 0 && r.items.length < ITEM_MAX) spawnItem(r);
}

/** Shoves: who each shover hits is decided from where everyone stands at the start of the tick. */
function resolveShoves(r: Round, inputs: Input[], events: RoundEvent[], opts: StepOptions): void {
  const pushes: { k: number; ix: number; iz: number }[] = [];
  r.bodies.forEach((s, si) => {
    const inp = inputs[si];
    if (!s.alive || !s.grounded || !inp.shove || s.shoveCooldown > 0) return;
    const mighty = s.power === POWER_MIGHTY;
    s.shoveCooldown = mighty ? Math.round(SHOVE_COOLDOWN_TICKS * MIGHTY_COOLDOWN_FACTOR) : SHOVE_COOLDOWN_TICKS;
    // The way the key points wins over the way the body still faces, so a shove goes where you aim.
    const aim = inp.mx !== 0 || inp.mz !== 0 ? Math.atan2(inp.mx, inp.mz) : s.facing;
    const hit: string[] = [];
    r.bodies.forEach((t, ti) => {
      if (ti === si || !t.alive || !t.grounded || (s.team >= 0 && s.team === t.team)) return;
      // Lag compensation: the hit is judged where the shover saw the target, the push lands on where it is now.
      const seen = opts.targetPose?.(s.id, t.id);
      const dx = (seen?.x ?? t.x) - s.x;
      const dz = (seen?.z ?? t.z) - s.z;
      const d = Math.hypot(dx, dz);
      if (d > (mighty ? SHOVE_RANGE * MIGHTY_RANGE_FACTOR : SHOVE_RANGE)) return;
      if (d > 1e-6 && Math.abs(wrapAngle(Math.atan2(dx, dz) - aim)) > SHOVE_HALF_ANGLE) return;
      const ux = d > 1e-6 ? dx / d : Math.sin(aim);
      const uz = d > 1e-6 ? dz / d : Math.cos(aim);
      // A shield turns the push away (and the shover still pays the cooldown).
      if (t.power === POWER_SHIELD) return;
      const imp = SHOVE_IMPULSE * (mighty ? MIGHTY_IMPULSE_FACTOR : 1) * (RULES[r.game].shoveFactor ?? 1);
      pushes.push({ k: ti, ix: ux * imp, iz: uz * imp });
      hit.push(t.id);
    });
    events.push({ t: 'shove', id: s.id, hit });
  });
  for (const p of pushes) {
    r.bodies[p.k].vx += p.ix;
    r.bodies[p.k].vz += p.iz;
  }
}

function collideBodies(r: Round): void {
  const min = BODY_RADIUS * 2;
  for (let a = 0; a < r.bodies.length; a++) {
    for (let c = a + 1; c < r.bodies.length; c++) {
      const p = r.bodies[a];
      const q = r.bodies[c];
      if (!p.alive || !q.alive || !p.grounded || !q.grounded) continue;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      // Exactly on top of each other: split along x, the same way on every machine.
      const nx = d < 1e-6 ? 1 : dx / d;
      const nz = d < 1e-6 ? 0 : dz / d;
      const half = (min - d) / 2;
      p.x -= nx * half;
      p.z -= nz * half;
      q.x += nx * half;
      q.z += nz * half;
      const vn = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
      if (vn < 0) {
        const imp = (-(1 + BODY_RESTITUTION) * vn) / 2;
        p.vx -= imp * nx;
        p.vz -= imp * nz;
        q.vx += imp * nx;
        q.vz += imp * nz;
      }
    }
  }
}

/** Kind of the tile under a body on the floor (plain when it is in the air). */
export function tileKindUnder(tiles: readonly Tile[], b: Pick<Body, 'x' | 'y' | 'z' | 'grounded'>): number {
  if (!b.grounded) return TILE_PLAIN;
  const k = standingOn(tiles, b);
  return k >= 0 ? tiles[k].kind : TILE_PLAIN;
}

/** Index of the tile a body stands on, or -1 (off the arena, over a fallen tile, or already below the floor). */
export function standingOn(tiles: readonly Tile[], b: Pick<Body, 'x' | 'y' | 'z'>): number {
  if (b.y < 0) return -1;
  const k = tileIndexAt(b.x, b.z);
  return k >= 0 && tiles[k].state !== 'gone' ? k : -1;
}

/**
 * One tick of a body's own motion: steering on the floor, gravity off it, then the move. `b.grounded` must already say
 * whether it stands on a tile. Shoves and collisions with other bodies are the round's job; a client uses this alone to
 * predict its own body.
 */
export function moveBody(b: Body, input: Input, wind?: { x: number; z: number }, kind = 0): boolean {
  let dashed = false;
  if (b.grounded) {
    dashed = tryDash(b, input);
    if (!dashed) steerBody(b, input, kind);
    if (kind === TILE_PAD) springOnPad(b);
  }
  else {
    b.vy -= GRAVITY * DT;
    b.y += b.vy * DT;
  }
  b.x += b.vx * DT;
  b.z += b.vz * DT;
  // Wind carries a body on the floor along without touching its velocity, so running into it still feels like running.
  if (wind && b.grounded) {
    b.x += wind.x * WIND_SPEED * DT;
    b.z += wind.z * WIND_SPEED * DT;
  }
  return dashed;
}

/** A pad throws a moving body on the way it already goes, up to PAD_SPEED. */
function springOnPad(b: Body): void {
  const v = Math.hypot(b.vx, b.vz);
  if (v < PAD_MIN_SPEED || v >= PAD_SPEED) return;
  b.vx *= PAD_SPEED / v;
  b.vz *= PAD_SPEED / v;
}

/** The wind now, or undefined when none blows. */
export function windOf(r: Pick<Round, 'event'>): { x: number; z: number } | undefined {
  if (r.event.kind !== EVENT_WIND) return undefined;
  const d = WIND_DIRS[r.event.dir] ?? WIND_DIRS[0];
  return { x: d[0], z: d[1] };
}

/** Events come and go on a schedule fixed by the seed: first one early, then one after each quiet gap. */
function eventRules(r: Round, events: RoundEvent[]): void {
  const e = r.event;
  if (e.kind !== EVENT_NONE) {
    if (e.kind === EVENT_QUAKE && r.tick % QUAKE_INTERVAL_TICKS === 0) forceCollapse(r, events);
    if (--e.left <= 0) {
      events.push({ t: 'eventEnd', kind: e.kind });
      e.kind = EVENT_NONE;
      e.left = 0;
      r.nextEventTick = r.tick + EVENT_GAP_TICKS;
    }
    return;
  }
  if (r.tick < r.nextEventTick) return;
  const kinds = RULES[r.game].events;
  e.kind = kinds[Math.floor(random(r) * kinds.length)];
  e.left = EVENT_DURATION_TICKS;
  e.dir = e.kind === EVENT_WIND ? Math.floor(random(r) * WIND_DIRS.length) : 0;
  events.push({ t: 'eventStart', kind: e.kind, dir: e.dir });
}

/**
 * Runs one tick. `inputs` is what each player wants, by id; a missing or broken input counts as no keys held.
 * Changes `r` in place and returns what happened, for sound and effects. Does nothing once the round is over.
 * Same seed, same ids and same inputs give the same round, tick for tick.
 */
export function stepRound(r: Round, inputs: Readonly<Record<string, Partial<Input> | undefined>>, opts: StepOptions = {}): RoundEvent[] {
  const events: RoundEvent[] = [];
  if (r.phase === 'over') return events;

  const rules = RULES[r.game];
  const ins = r.bodies.map((b) => (b.alive ? sanitizeInput(inputs[b.id]) : { ...NO_INPUT }));

  const ctx: TickContext = { inputs: ins, events };

  // Which tile each body stands on, as the tick starts.
  for (const b of r.bodies) if (b.alive) b.grounded = standingOn(r.tiles, b) >= 0;

  for (const b of r.bodies) if (b.shoveCooldown > 0) b.shoveCooldown--;
  resolveShoves(r, ins, events, opts);
  rules.beforeMove?.(r, ctx);

  const wind = windOf(r);
  r.bodies.forEach((b, k) => {
    if (b.alive && moveBody(b, ins[k], wind, tileKindUnder(r.tiles, b))) events.push({ t: 'dash', id: b.id });
  });
  collideBodies(r);

  // Shaking tiles count down; then whoever stands on a solid one starts it shaking.
  let fell = false;
  for (const t of r.tiles) {
    if (t.state !== 'shaking') continue;
    t.timer--;
    if (t.timer <= 0) {
      t.state = 'gone';
      events.push({ t: 'tileFall', i: t.i, j: t.j });
      fell = true;
    }
  }
  // Whatever lay on a tile that has gone is gone with it (a power-up left hanging over the hole could never be taken, and would use up a slot for ever).
  if (fell) {
    const onFloor = (x: number, z: number) => {
      const k = tileIndexAt(x, z);
      return k >= 0 && r.tiles[k].state !== 'gone';
    };
    r.items = r.items.filter((it) => onFloor(it.x, it.z));
    r.stars = r.stars.filter((s) => onFloor(s.x, s.z));
  }
  rules.floor?.(r, ctx);

  eventRules(r, events);
  itemRules(r, events);
  rules.play?.(r, ctx);
  for (const b of r.bodies) {
    if (!b.alive || b.y >= ELIMINATION_Y || rules.fell?.(r, b, ctx)) continue;
    b.alive = false;
    b.grounded = false;
    b.outTick = r.tick;
    events.push({ t: 'out', id: b.id });
  }

  r.tick++;
  if (r.tick >= rules.limitTicks || rules.over(r)) {
    r.phase = 'over';
    r.placements = rules.rank(r);
    events.push({ t: 'end' });
  }
  return events;
}
