import { buildTiles, floorKind, isHole, type Floor, tileCenterX, tileCenterZ, tileIndex, tileIndexAt, type Layout } from './arena';
import { sanitizeInput, steerBody, wrapAngle } from './body';
import {
  BODY_RADIUS,
  EVENT_DURATION_TICKS,
  EVENT_FIRST_TICKS,
  EVENT_GAP_TICKS,
  GOLD_STAR_VALUE,
  QUAKE_INTERVAL_TICKS,
  WIND_SPEED,
  BODY_RESTITUTION,
  DT,
  ELIMINATION_Y,
  FORCE_INTERVAL_TICKS,
  FORCE_START_TICKS,
  GRAVITY,
  ITEM_FIRST_TICKS,
  ITEM_MAX,
  ITEM_PICK_RADIUS,
  ITEM_SPAWN_TICKS,
  MIGHTY_COOLDOWN_FACTOR,
  MIGHTY_IMPULSE_FACTOR,
  MIGHTY_POWER_TICKS,
  MIGHTY_RANGE_FACTOR,
  SHIELD_POWER_TICKS,
  SPEED_POWER_TICKS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROUND_LIMIT_TICKS,
  SHOVE_COOLDOWN_TICKS,
  SHOVE_HALF_ANGLE,
  SHOVE_IMPULSE,
  SHOVE_RANGE,
  SPAWN_RADIUS,
  STAR_MAX,
  STAR_PICK_RADIUS,
  STAR_SPAWN_TICKS,
  STAR_START,
  STARS_ROUND_TICKS,
  SWEEP_ACC,
  SWEEP_FORCE_INTERVAL_TICKS,
  SWEEP_FORCE_START_TICKS,
  SWEEP_HALF_WIDTH,
  SWEEP_HUB,
  SWEEP_KNOCK,
  SWEEP_REACH,
  SWEEP_ROUND_LIMIT_TICKS,
  SWEEP_W0,
  TILE_DWELL_TICKS,
  TILE_SHAKE_TICKS,
} from './constants';
import { tryDash, WIND_DIRS } from './body';
import { PAD_MIN_SPEED, PAD_SPEED } from './constants';
import { nextRandom } from './rng';
import { EVENT_GOLD, EVENT_NONE, EVENT_QUAKE, EVENT_WIND, NO_INPUT, POWER_COUNT, POWER_MIGHTY, POWER_NONE, POWER_SHIELD, POWER_SPEED, TILE_PAD, TILE_PLAIN, type Body, type GameId, type Input, type Placement, type Round, type RoundEvent, type Tile } from './types';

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
    return { id, x, y: 0, z, vx: 0, vy: 0, vz: 0, facing: Math.atan2(-x, -z), alive: true, grounded: true, shoveCooldown: 0, dashCooldown: 0, outTick: -1, score: 0, power: POWER_NONE, powerLeft: 0 };
  });
  const r: Round = { game, seed: seed >>> 0, rngState: seed >>> 0, tick: 0, phase: 'running', bodies, tiles, stars: [], items: [], placements: [], startCount: n, event: { kind: EVENT_NONE, left: 0, dir: 0 }, nextEventTick: EVENT_FIRST_TICKS, layout, floor };
  if (game === 'stars') for (let k = 0; k < STAR_START; k++) spawnStar(r);
  return r;
}

/** Where the body at angle `a` on the spawn ring starts: the ring spot itself, or the middle of the nearest tile when there is a hole there. */
function spawnPoint(tiles: readonly Tile[], a: number): [number, number] {
  const x = SPAWN_RADIUS * Math.sin(a);
  const z = SPAWN_RADIUS * Math.cos(a);
  const own = tileIndexAt(x, z);
  if (own >= 0 && tiles[own].state !== 'gone') return [x, z];
  let best: [number, number] = [x, z];
  let bestD = Infinity;
  for (const t of tiles) {
    if (t.state === 'gone') continue;
    const cx = tileCenterX(t.i);
    const cz = tileCenterZ(t.j);
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = [cx, cz];
    }
  }
  return best;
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
  };
}

/** The body with this id, or undefined. */
export function bodyById(r: Round, id: string): Body | undefined {
  return r.bodies.find((b) => b.id === id);
}

/** Number of bodies still in the round. */
export function aliveCount(r: Round): number {
  let n = 0;
  for (const b of r.bodies) if (b.alive) n++;
  return n;
}

function random(r: Round): number {
  const { state, value } = nextRandom(r.rngState);
  r.rngState = state;
  return value;
}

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

function startShake(r: Round, k: number, events: RoundEvent[]): void {
  const t = r.tiles[k];
  t.state = 'shaking';
  t.timer = TILE_SHAKE_TICKS;
  events.push({ t: 'tileShake', i: t.i, j: t.j });
}

/** A solid tile with an open side (outside the arena or already fallen) is an edge. */
function isEdge(r: Round, k: number): boolean {
  const { i, j } = r.tiles[k];
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const o = tileIndex(i + di, j + dj);
    if (o < 0 || r.tiles[o].state === 'gone') return true;
  }
  return false;
}

function forceCollapse(r: Round, events: RoundEvent[]): void {
  const solid: number[] = [];
  for (let k = 0; k < r.tiles.length; k++) if (r.tiles[k].state === 'solid') solid.push(k);
  if (solid.length === 0) return;
  const edge = solid.filter((k) => isEdge(r, k));
  const pool = edge.length > 0 ? edge : solid;
  startShake(r, pool[Math.floor(random(r) * pool.length)], events);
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
      if (ti === si || !t.alive || !t.grounded) return;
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
      const imp = mighty ? SHOVE_IMPULSE * MIGHTY_IMPULSE_FACTOR : SHOVE_IMPULSE;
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

/** Back on the ring spot this body started on, standing still. */
function respawn(r: Round, b: Body): void {
  const k = r.bodies.indexOf(b);
  [b.x, b.z] = spawnPoint(r.tiles, (Math.PI * 2 * k) / r.startCount);
  b.y = 0;
  b.vx = b.vy = b.vz = 0;
  b.facing = Math.atan2(-b.x, -b.z);
  b.grounded = true;
}

/** The star game's own rules: picking stars up, and new ones appearing. */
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

/** Two left out of three or more: the floor starts going at once, so the ones already out do not wait long for the end. */
function finalDuel(r: Round): boolean {
  return r.startCount > 2 && aliveCount(r) <= 2;
}

/** The wind now, or undefined when none blows. */
function windOf(r: Round): { x: number; z: number } | undefined {
  if (r.event.kind !== EVENT_WIND) return undefined;
  const d = WIND_DIRS[r.event.dir] ?? WIND_DIRS[0];
  return { x: d[0], z: d[1] };
}

/** Which events a game can have. */
function eventsFor(game: GameId): number[] {
  return game === 'stars' ? [EVENT_WIND, EVENT_GOLD] : [EVENT_WIND, EVENT_QUAKE];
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
  const kinds = eventsFor(r.game);
  e.kind = kinds[Math.floor(random(r) * kinds.length)];
  e.left = EVENT_DURATION_TICKS;
  e.dir = e.kind === EVENT_WIND ? Math.floor(random(r) * WIND_DIRS.length) : 0;
  events.push({ t: 'eventStart', kind: e.kind, dir: e.dir });
}

function finish(r: Round, events: RoundEvent[]): void {
  r.phase = 'over';
  if (r.game === 'stars') {
    r.placements = r.bodies.map((b): Placement => ({ id: b.id, place: 1 + r.bodies.filter((o) => o.score > b.score).length }));
    r.placements.sort((a, b) => a.place - b.place);
    events.push({ t: 'end' });
    return;
  }
  const key = (b: Body) => (b.alive ? Number.POSITIVE_INFINITY : b.outTick);
  r.placements = r.bodies.map((b): Placement => ({ id: b.id, place: 1 + r.bodies.filter((o) => key(o) > key(b)).length }));
  r.placements.sort((a, b) => a.place - b.place);
  events.push({ t: 'end' });
}

/**
 * Runs one tick. `inputs` is what each player wants, by id; a missing or broken input counts as no keys held.
 * Changes `r` in place and returns what happened, for sound and effects. Does nothing once the round is over.
 * Same seed, same ids and same inputs give the same round, tick for tick.
 */
export function stepRound(r: Round, inputs: Readonly<Record<string, Partial<Input> | undefined>>, opts: StepOptions = {}): RoundEvent[] {
  const events: RoundEvent[] = [];
  if (r.phase === 'over') return events;

  const ins = r.bodies.map((b) => (b.alive ? sanitizeInput(inputs[b.id]) : { ...NO_INPUT }));

  // Which tile each body stands on, as the tick starts.
  for (const b of r.bodies) if (b.alive) b.grounded = standingOn(r.tiles, b) >= 0;

  for (const b of r.bodies) if (b.shoveCooldown > 0) b.shoveCooldown--;
  resolveShoves(r, ins, events, opts);
  if (r.game === 'sweep') knockBySweepers(r);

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
  if (r.game === 'collapse') {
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
        if (t.dwell >= TILE_DWELL_TICKS) startShake(r, k, events);
      } else if (t.dwell > 0) t.dwell--;
    });
    if (r.tick >= FORCE_START_TICKS && (r.tick - FORCE_START_TICKS) % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, events);
    else if (finalDuel(r) && r.tick % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, events);
  } else if (r.game === 'sweep') {
    if (r.tick >= SWEEP_FORCE_START_TICKS && (r.tick - SWEEP_FORCE_START_TICKS) % SWEEP_FORCE_INTERVAL_TICKS === 0) forceCollapse(r, events);
    else if (finalDuel(r) && r.tick % FORCE_INTERVAL_TICKS === 0) forceCollapse(r, events);
  }

  eventRules(r, events);
  itemRules(r, events);
  if (r.game === 'stars') starsRules(r, events);
  for (const b of r.bodies) {
    if (b.alive && b.y < ELIMINATION_Y) {
      if (r.game === 'stars') {
        // Falling costs half the stars, and you are back on your own spot at once.
        b.score = Math.floor(b.score / 2);
        respawn(r, b);
        events.push({ t: 'respawn', id: b.id });
        continue;
      }
      b.alive = false;
      b.grounded = false;
      b.outTick = r.tick;
      events.push({ t: 'out', id: b.id });
    }
  }

  r.tick++;
  if (r.game === 'stars') {
    if (r.tick >= STARS_ROUND_TICKS) finish(r, events);
    return events;
  }
  const alive = aliveCount(r);
  const limit = r.game === 'sweep' ? SWEEP_ROUND_LIMIT_TICKS : ROUND_LIMIT_TICKS;
  if ((r.startCount > 1 ? alive <= 1 : alive === 0) || r.tick >= limit) finish(r, events);
  return events;
}
