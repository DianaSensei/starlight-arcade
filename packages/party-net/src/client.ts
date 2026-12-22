import {
  buildTiles,
  kickBall,
  EVENT_WIND,
  moveBody,
  MIGHTY_COOLDOWN_FACTOR,
  POWER_MIGHTY,
  rollBall,
  SHOVE_COOLDOWN_TICKS,
  sanitizeInput,
  standingOn,
  tileKindUnder,
  touchBall,
  TICK_HZ,
  WIND_DIRS,
  wrapAngle,
  type Ball,
  type Body,
  type GameId,
  type Input,
  type Placement,
  type RoundEvent,
  type Item,
  type Star,
  type Tile,
} from '@starlight/party-sim';
import {
  INPUT_REDUNDANCY,
  parseServerMessage,
  PROTOCOL_VERSION,
  SNAPSHOT_EVERY_TICKS,
  type Phase,
  type RosterEntry,
  type ServerMessage,
  type WireBody,
  type WireInput,
} from './protocol';

export type ConnStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';

export interface ClientOptions {
  /** Hands a raw message to the connection. Called only while the connection is open. */
  send: (raw: string) => void;
  /** Monotonic milliseconds. */
  now: () => number;
  name: string;
  /** Bean colour asked for (0..7); the room gives another if it is taken. */
  color?: number;
  /** Ask the server to list this room publicly (only counts for whoever opens the room). */
  isPublic?: boolean;
}

/** A body ready to draw. */
export interface RenderBody {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  alive: boolean;
  grounded: boolean;
  shoveCooldown: number;
  /** Bean colour from the roster. */
  color: number;
  /** True for the body of this client's own player. */
  mine: boolean;
  /** Stars held (the star game). */
  score: number;
  /** The power held (POWER_*) and ticks left on it. */
  power: number;
  powerLeft: number;
  /** Ticks until the next dash. */
  dashCooldown: number;
  /** Holding the bomb. */
  carry: boolean;
  /** 0 or 1 in a team game, else -1. */
  team: number;
}

/** How a player has done in this room. */
export interface PersonRecord {
  wins: number;
  rounds: number;
  /** Wins in a row, up to now. */
  streak: number;
  /** Their round trip, ms, or null while it is not known. */
  pingMs: number | null;
}

export interface RenderState {
  status: ConnStatus;
  me: string | null;
  spectator: boolean;
  phase: Phase;
  /** Ticks left in the countdown or the results, estimated for this instant. */
  leftTicks: number;
  bodies: RenderBody[];
  tiles: Tile[];
  roster: RosterEntry[];
  /** Records by player id. */
  people: ReadonlyMap<string, PersonRecord>;
  placements: Placement[];
  rttMs: number;
  /** Estimated server tick now. */
  serverTick: number;
  /** The game of this room (the next round's, in the lobby). */
  game: GameId;
  /** This player chooses the game. */
  host: boolean;
  /** Stars on the floor. */
  stars: Star[];
  /** Power-ups on the floor. */
  items: Item[];
  /** The event going on: kind (0 none), ticks left, wind direction. */
  event: { kind: number; left: number; dir: number };
  /** Ticks until the bomb goes off, estimated for this instant (0: there is none). */
  bombLeft: number;
  /** The football, or null in every other game. */
  ball: Ball | null;
  /** Goals of team 0 and team 1 (the football game). */
  goals: [number, number];
  /** The map of the round: positions in LAYOUTS and FLOORS. */
  map: { layout: number; floor: number };
  /** The cup: rounds played and rounds in all (0 in all: no cup). */
  cup: { done: number; total: number };
  /** Round tick as the server will see it when what this client does now arrives (for drawing the sweeper bars fairly). */
  roundTick: number;
}

interface SnapBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  alive: boolean;
  grounded: boolean;
  cd: number;
  score: number;
  power: number;
  pl: number;
  dc: number;
  carry: boolean;
  team: number;
}

interface Snap {
  tick: number;
  recvAt: number;
  phase: Phase;
  game: GameId;
  rt: number;
  stars: Star[];
  items: Item[];
  /** The event going on: kind, ticks left, wind direction. */
  rev: number[];
  bomb: number;
  ball: Ball | null;
  /** Who touched the ball last, by id. */
  ballBy: string | null;
  goals: number[];
  map: number[];
  cup: number[];
  left: number;
  ack: number;
  roster: RosterEntry[];
  order: string[];
  bodies: Map<string, SnapBody>;
  tiles: Tile[];
  place: Placement[];
}

/** A drawn position more than this far from the corrected one jumps; smaller errors are smoothed away, m. */
export const SMOOTH_ERROR_MAX = 0.15;
/** Time constant of the smoothing, s. */
const SMOOTH_TIME = 0.1;
/** A drawn ball further than this from the corrected one jumps (a kick-off), m. */
const BALL_JUMP = 2.5;
/** How near to the own body the ball is always drawn where the client expects it, m. */
const BALL_NEAR = 3.5;
/** Longest a body is extrapolated past the newest snapshot, ticks. */
export const EXTRAPOLATE_MAX_TICKS = 6;
const MIN_DELAY_TICKS = 2;
const MAX_DELAY_TICKS = 8;
const PENDING_MAX = 180;
const SYNC_WINDOW = 40;

const decodeBody = (w: WireBody): SnapBody => ({ x: w[1], y: w[2], z: w[3], vx: w[4], vy: w[5], vz: w[6], facing: w[7], alive: (w[8] & 1) !== 0, grounded: (w[8] & 2) !== 0, cd: w[9], score: w[10], power: w[11], pl: w[12], dc: w[13], carry: (w[8] & 4) !== 0, team: (w[8] & 8) === 0 ? -1 : (w[8] & 16) === 0 ? 0 : 1 });

const toBody = (id: string, s: SnapBody): Body => ({ id, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, facing: s.facing, alive: s.alive, grounded: s.grounded, shoveCooldown: s.cd, outTick: -1, score: s.score, power: s.power, powerLeft: s.pl, dashCooldown: s.dc, carry: s.carry, team: s.team });

/**
 * The client side of a party: talks the protocol, predicts its own body, blends everyone else's snapshots into smooth
 * motion, and keeps a clock in step with the server. Transport-agnostic: the owner calls `onOpen`/`onClose`/`receive`
 * for the connection and `update` once a frame, then reads `view()`.
 */
export class PartyClient {
  status: ConnStatus = 'connecting';
  me: string | null = null;
  lastError: string | null = null;
  /** Ticks per second the server runs at. */
  private tickHz = TICK_HZ;
  private token: string | null = null;
  private snaps: Snap[] = [];
  private events: RoundEvent[] = [];
  private people: ReadonlyMap<string, PersonRecord> = new Map();
  private seq = 0;
  private pending: WireInput[] = [];
  private predicted: Body | null = null;
  private err = { x: 0, z: 0 };
  private ball: Ball | null = null;
  private ballErr = { x: 0, z: 0 };
  /** 1: the ball is drawn where the client expects it now; 0: in the past, together with the other bodies. */
  private ballOwn = 0;
  /** The other bodies as the ball may meet them: from the newest snapshot, carried on at their speed for a few ticks. */
  private others: { x: number; z: number; vx: number; vz: number; facing: number; left: number }[] = [];
  /** The own body was the last to touch the ball, as far as the client can tell. */
  private ballMine = false;
  private acc = 0;
  private sinceSend = 0;
  private lastFrame: number | null = null;
  private offset = 0;
  private synced = false;
  private samples: number[] = [];
  private rtt = 0;
  private jitter = 0;
  private lastArrival: { at: number; tick: number } | null = null;
  private tiles: Tile[] = buildTiles();
  private away = false;
  private lastPhase: Phase = 'lobby';
  private wantReady = false;
  private wantGame: GameId | null = null;
  private pickSentAt = -Infinity;
  private pingDue = 0;
  /** How often and how far the server corrected the predicted body (for tests and tuning). */
  readonly stats = { reconciles: 0, maxCorrection: 0, hardSnaps: 0 };

  constructor(private readonly opts: ClientOptions) {}

  private get tickMs(): number {
    return 1000 / this.tickHz;
  }

  // ---- connection ----------------------------------------------------------------------------------------------

  /** The connection opened (or reopened): say hello, with the secret if we have one. */
  onOpen(): void {
    this.send({ t: 'hello', v: PROTOCOL_VERSION, name: this.opts.name, ...(this.token ? { resume: this.token } : {}), ...(this.opts.color !== undefined ? { color: this.opts.color } : {}), ...(this.opts.isPublic ? { pub: true } : {}) });
    this.status = this.token ? 'reconnecting' : 'connecting';
  }

  /** The connection is gone. The owner should reopen it and call `onOpen` again. */
  onClose(): void {
    if (this.status !== 'closed') this.status = 'reconnecting';
  }

  /** Tab hidden or shown. */
  setAway(on: boolean): void {
    this.away = on;
    if (this.status === 'online') this.send({ t: 'away', on });
  }

  /** The host asks for a game (remembered until the room has it, so a choice made before joining still lands). */
  pickGame(game: GameId): void {
    this.wantGame = game;
    this.pickSentAt = -Infinity;
    const last = this.snaps[this.snaps.length - 1];
    if (last) this.maybePick(last);
  }

  /** The host sets the length of a cup (0 none, 3 or 5). */
  setCup(rounds: number): void {
    this.send({ t: 'cup', rounds });
  }

  private maybePick(snap: Snap): void {
    if (!this.wantGame) return;
    if (snap.cup[0] > 0) {
      this.wantGame = null; // a cup picks its own games
      return;
    }
    if (snap.game === this.wantGame) {
      this.wantGame = null;
      return;
    }
    const me = snap.roster.find((r) => r.id === this.me);
    if (!me || snap.phase !== 'lobby') return;
    if (!me.host) {
      this.wantGame = null; // only the host can choose
      return;
    }
    const now = this.opts.now();
    if (now - this.pickSentAt < 500) return;
    this.pickSentAt = now;
    this.send({ t: 'pick', game: this.wantGame });
  }

  /** Ready to play. Remembered, and said again after every (re)connection, so it is never lost to a slow link. */
  setReady(on: boolean): void {
    this.wantReady = on;
    if (this.status === 'online') this.send({ t: 'ready', on });
  }

  private send(m: unknown): void {
    if (this.status === 'closed') return;
    this.opts.send(JSON.stringify(m));
  }

  // ---- messages in ---------------------------------------------------------------------------------------------

  receive(raw: string): void {
    const m = parseServerMessage(raw);
    if (!m) return;
    if (m.t === 'welcome') this.onWelcome(m);
    else if (m.t === 'snap') this.onSnap(m);
    else if (m.t === 'pong') this.onPong(m);
    else if (m.t === 'people') this.people = new Map(m.list.map(([id, wins, rounds, streak, ping]) => [id, { wins, rounds, streak, pingMs: ping > 0 ? ping : null }]));
    else if (m.t === 'error') {
      this.lastError = m.code;
      if (m.code === 'version') this.status = 'closed';
    }
  }

  private onWelcome(m: Extract<ServerMessage, { t: 'welcome' }>): void {
    this.me = m.id;
    this.token = m.resume;
    this.tickHz = m.tickHz > 0 ? m.tickHz : TICK_HZ;
    this.status = 'online';
    this.lastError = null;
    if (!m.resumed) {
      this.snaps = [];
      this.pending = [];
      this.predicted = null;
      this.err = { x: 0, z: 0 };
      this.ball = null;
      this.synced = false;
      this.samples = [];
    }
    this.pingDue = 0;
    this.sendPing();
    if (this.wantReady) this.send({ t: 'ready', on: true });
    if (this.away) this.send({ t: 'away', on: true });
  }

  private sendPing(): void {
    this.send({ t: 'ping', c: this.opts.now(), ...(this.rtt > 0 ? { rtt: Math.round(this.rtt) } : {}) });
  }

  private onPong(m: Extract<ServerMessage, { t: 'pong' }>): void {
    const now = this.opts.now();
    const rtt = Math.max(0, now - m.c);
    this.rtt = this.rtt === 0 ? rtt : this.rtt * 0.7 + rtt * 0.3;
    this.addSample(m.tick + rtt / 2 / this.tickMs - now / this.tickMs);
  }

  /** One estimate of (server tick - local tick count); the largest recent one is the one with the least delay in it. */
  private addSample(v: number): void {
    this.samples.push(v);
    if (this.samples.length > SYNC_WINDOW) this.samples.shift();
    const target = Math.max(...this.samples);
    if (!this.synced || Math.abs(target - this.offset) > 6) {
      this.offset = target;
      this.synced = true;
    } else this.offset += (target - this.offset) * 0.1;
  }

  private onSnap(m: Extract<ServerMessage, { t: 'snap' }>): void {
    const now = this.opts.now();
    const last = this.snaps[this.snaps.length - 1];
    if (last && m.tick <= last.tick) return; // old or repeated
    const order = m.bodies.map((b) => b[0]);
    const bodies = new Map<string, SnapBody>(m.bodies.map((b) => [b[0], decodeBody(b)]));
    if (m.tiles.length === this.tiles.length * 2) {
      this.tiles.forEach((t, k) => {
        const wire = m.tiles[k * 2];
        const code = wire % 3;
        t.kind = Math.floor(wire / 3) % 3;
        t.owner = Math.floor(wire / 9) - 1;
        t.state = code === 0 ? 'solid' : code === 1 ? 'shaking' : 'gone';
        const v = m.tiles[k * 2 + 1];
        t.timer = code === 1 ? v : 0;
        t.dwell = code === 0 ? v : 0;
      });
    }
    const stars: Star[] = [];
    for (let k = 0; k < m.stars.length; k += 2) stars.push({ x: m.stars[k], z: m.stars[k + 1] });
    const items: Item[] = [];
    for (let k = 0; k < m.items.length; k += 3) items.push({ kind: m.items[k], x: m.items[k + 1], z: m.items[k + 2] });
    const snap: Snap = { tick: m.tick, recvAt: now, phase: m.phase, game: m.game, rt: m.rt, stars, items, rev: m.rev, bomb: m.bomb, ball: m.ball.length === 5 ? { x: m.ball[0], z: m.ball[1], vx: m.ball[2], vz: m.ball[3] } : null, ballBy: m.ball.length === 5 ? (order[m.ball[4]] ?? null) : null, goals: m.goals, map: m.map, cup: m.cup, left: m.left, ack: m.ack, roster: m.roster, order, bodies, tiles: this.tiles.map((t) => ({ ...t })), place: m.place ?? [] };
    this.snaps.push(snap);
    if (this.snaps.length > 32) this.snaps.shift();
    this.events.push(...m.ev);

    // Clock and jitter.
    this.addSample(m.tick - now / this.tickMs);
    if (this.lastArrival) {
      const dTicks = (now - this.lastArrival.at) / this.tickMs;
      const expected = m.tick - this.lastArrival.tick;
      this.jitter += (Math.abs(dTicks - expected) - this.jitter) * 0.1;
    }
    this.lastArrival = { at: now, tick: m.tick };

    this.reconcile(snap);
    this.maybePick(snap);
  }

  /** Puts the predicted body back on the server's and replays the inputs the server has not used yet. */
  private reconcile(snap: Snap): void {
    const sb = this.me ? snap.bodies.get(this.me) : undefined;
    const ballBefore = this.ball;
    this.ball = snap.ball && { ...snap.ball };
    this.ballMine = snap.ballBy !== null && snap.ballBy === this.me;
    this.others = [];
    if (this.ball) for (const [id, o] of snap.bodies) if (id !== this.me && o.alive && o.grounded) this.others.push({ x: o.x, z: o.z, vx: o.vx, vz: o.vz, facing: o.facing, left: EXTRAPOLATE_MAX_TICKS });
    if (!sb || !this.me) {
      this.predicted = null;
      return;
    }
    this.pending = this.pending.filter((i) => i.seq > snap.ack);
    // A new round puts everyone back at the spawn: that is not a prediction error, so it is not measured.
    const continuing = this.lastPhase === 'playing' && snap.phase === 'playing';
    this.lastPhase = snap.phase;
    const before = this.predicted && continuing ? { x: this.predicted.x + this.err.x, z: this.predicted.z + this.err.z } : null;
    const b = toBody(this.me, sb);
    if (snap.phase === 'playing' && b.alive) {
      for (const i of this.pending) this.predictStep(b, i);
    }
    this.predicted = b;
    if (this.ball && ballBefore) {
      const x = ballBefore.x + this.ballErr.x - this.ball.x;
      const z = ballBefore.z + this.ballErr.z - this.ball.z;
      this.ballErr = Math.hypot(x, z) < BALL_JUMP ? { x, z } : { x: 0, z: 0 };
    } else this.ballErr = { x: 0, z: 0 };
    if (before) {
      const ex = before.x - b.x;
      const ez = before.z - b.z;
      const miss = Math.hypot(ex, ez);
      this.stats.reconciles++;
      this.stats.maxCorrection = Math.max(this.stats.maxCorrection, miss);
      if (miss <= SMOOTH_ERROR_MAX) this.err = { x: ex, z: ez };
      else {
        this.err = { x: 0, z: 0 };
        this.stats.hardSnaps++;
      }
    } else this.err = { x: 0, z: 0 };
  }

  private predictStep(b: Body, i: Pick<Input, 'mx' | 'mz' | 'shove' | 'dash'>): void {
    b.grounded = standingOn(this.tiles, b) >= 0;
    const rev = this.snaps[this.snaps.length - 1]?.rev;
    const wind = rev && rev[0] === EVENT_WIND ? WIND_DIRS[rev[2]] : undefined;
    const input = sanitizeInput(i);
    const blow = wind ? { x: wind[0], z: wind[1] } : undefined;
    // The same order as the server's tick: the kick, the body, the ball.
    if (b.shoveCooldown > 0) b.shoveCooldown--;
    if (input.shove && b.shoveCooldown === 0 && b.grounded) {
      b.shoveCooldown = b.power === POWER_MIGHTY ? Math.round(SHOVE_COOLDOWN_TICKS * MIGHTY_COOLDOWN_FACTOR) : SHOVE_COOLDOWN_TICKS;
      if (this.ball && kickBall(this.ball, b, input)) this.ballMine = true;
    }
    moveBody(b, input, blow, tileKindUnder(this.tiles, b));
    if (!this.ball) return;
    rollBall(this.ball, blow);
    for (const o of this.others) {
      if (o.left-- > 0) {
        o.x += o.vx / this.tickHz;
        o.z += o.vz / this.tickHz;
      } else o.vx = o.vz = 0;
      if (touchBall(this.ball, o)) this.ballMine = false;
    }
    if (b.grounded && touchBall(this.ball, b)) this.ballMine = true;
  }

  // ---- the frame -----------------------------------------------------------------------------------------------

  /** Estimated server tick at local time `ms`. */
  serverTickAt(ms: number): number {
    return ms / this.tickMs + this.offset;
  }

  /** How many ticks behind the server's now the other bodies are drawn. */
  get interpDelayTicks(): number {
    return Math.min(MAX_DELAY_TICKS, Math.max(MIN_DELAY_TICKS, Math.ceil(SNAPSHOT_EVERY_TICKS + 2 * this.jitter) + 1));
  }

  /**
   * Call once a frame. Runs the client's fixed ticks (30 a second, whatever the frame rate): each takes the player's
   * keys, predicts the own body, and sends the input.
   */
  update(readInput: () => Input): void {
    const now = this.opts.now();
    const dt = this.lastFrame === null ? 0 : Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.err.x *= Math.exp(-dt / SMOOTH_TIME);
    this.err.z *= Math.exp(-dt / SMOOTH_TIME);
    this.ballErr.x *= Math.exp(-dt / SMOOTH_TIME);
    this.ballErr.z *= Math.exp(-dt / SMOOTH_TIME);
    const near = this.ball && this.predicted ? Math.hypot(this.ball.x - this.predicted.x, this.ball.z - this.predicted.z) < BALL_NEAR : false;
    this.ballOwn = this.predicted && (this.ballMine || near) ? Math.min(1, this.ballOwn + dt * 6) : Math.max(0, this.ballOwn - dt * 3);
    if (this.status !== 'online') return;
    this.acc += dt;
    const step = 1 / this.tickHz;
    while (this.acc >= step) {
      this.acc -= step;
      this.clientTick(readInput());
    }
  }

  private spectator(): boolean {
    const last = this.snaps[this.snaps.length - 1];
    const mine = last?.roster.find((r) => r.id === this.me);
    return !mine || mine.spectator;
  }

  private clientTick(input: Input): void {
    if (this.away || this.spectator()) return;
    const clean = sanitizeInput(input);
    const entry: WireInput = { seq: this.seq++, mx: clean.mx, mz: clean.mz, shove: clean.shove, dash: clean.dash };
    this.pending.push(entry);
    if (this.pending.length > PENDING_MAX) this.pending.shift();
    const last = this.snaps[this.snaps.length - 1];
    if (this.predicted && last?.phase === 'playing' && this.predicted.alive) this.predictStep(this.predicted, entry);
    const seen = Math.floor(this.serverTickAt(this.opts.now()) - this.interpDelayTicks);
    this.send({ t: 'input', ins: this.pending.slice(-INPUT_REDUNDANCY), seen });
    if (++this.sinceSend >= this.tickHz) {
      this.sinceSend = 0;
      this.sendPing();
    }
  }

  /** What happened since the last call (shoves, tiles, eliminations), for sound and effects. */
  takeEvents(): RoundEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** The newest server state received, undelayed: what the server said last. */
  latestBodies(): ReadonlyMap<string, SnapBody> {
    return this.snaps[this.snaps.length - 1]?.bodies ?? new Map();
  }

  get latestAck(): number {
    return this.snaps[this.snaps.length - 1]?.ack ?? -1;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get jitterTicks(): number {
    return this.jitter;
  }

  view(): RenderState {
    const now = this.opts.now();
    const est = this.serverTickAt(now);
    const last = this.snaps[this.snaps.length - 1];
    const empty: RenderState = { status: this.status, me: this.me, spectator: this.spectator(), phase: 'lobby', leftTicks: 0, bodies: [], tiles: this.tiles, roster: [], people: this.people, placements: [], rttMs: this.rtt, serverTick: est, game: 'collapse', host: false, stars: [], items: [], event: { kind: 0, left: 0, dir: 0 }, bombLeft: 0, ball: null, goals: [0, 0], map: { layout: 0, floor: 0 }, cup: { done: 0, total: 0 }, roundTick: 0 };
    if (!last) return empty;
    const renderTick = est - this.interpDelayTicks;
    const names = new Map(last.roster.map((r) => [r.id, r.name]));
    const colors = new Map(last.roster.map((r) => [r.id, r.color ?? 0]));
    const bodies: RenderBody[] = [];
    for (const id of last.order) {
      const mine = id === this.me;
      if (mine && this.predicted) {
        const p = this.predicted;
        // The own body steps 30 times a second; carry it on by the part of a tick that has passed since, or it moves in
        // visible jumps on a 120 Hz screen (no wait for the next tick, so no added delay).
        const ahead = last.phase === 'playing' && p.alive && p.grounded ? Math.min(this.acc, 1 / this.tickHz) : 0;
        bodies.push({ id, name: names.get(id) ?? id, x: p.x + this.err.x + p.vx * ahead, y: p.y, z: p.z + this.err.z + p.vz * ahead, vx: p.vx, vz: p.vz, facing: p.facing, alive: p.alive, grounded: p.grounded, shoveCooldown: last.bodies.get(id)?.cd ?? 0, color: colors.get(id) ?? 0, mine, score: last.bodies.get(id)?.score ?? 0, power: last.bodies.get(id)?.power ?? 0, powerLeft: last.bodies.get(id)?.pl ?? 0, dashCooldown: p.dashCooldown, carry: p.carry, team: p.team });
        continue;
      }
      bodies.push(this.blend(id, renderTick, names.get(id) ?? id, mine, colors.get(id) ?? 0));
    }
    return {
      ...empty,
      phase: last.phase,
      game: last.game,
      host: last.roster.find((r) => r.id === this.me)?.host ?? false,
      stars: last.stars,
      items: last.items,
      event: { kind: last.rev[0], left: last.rev[1], dir: last.rev[2] },
      bombLeft: last.bomb > 0 ? Math.max(1, last.bomb - Math.max(0, est - last.tick)) : 0,
      ball: this.drawnBall(renderTick),
      goals: [last.goals[0] ?? 0, last.goals[1] ?? 0],
      map: { layout: last.map[0], floor: last.map[1] },
      cup: { done: last.cup[0], total: last.cup[1] },
      roundTick: last.phase === 'playing' ? last.rt + Math.max(0, est + this.rtt / 2 / this.tickMs - last.tick) : last.rt,
      leftTicks: Math.max(0, last.left - Math.max(0, Math.floor(est - last.tick))),
      bodies,
      tiles: last.tiles,
      roster: last.roster,
      placements: last.place,
    };
  }

  /**
   * The ball to draw. The other bodies are drawn a moment in the past and the own one in the present, so the ball
   * belongs to whichever of the two it is with: the present after an own touch or close by, the past otherwise (or a
   * rival's dribble would run ahead of the rival).
   */
  private drawnBall(renderTick: number): Ball | null {
    if (!this.ball) return null;
    const ahead = this.predicted ? Math.min(this.acc, 1 / this.tickHz) : 0;
    const now: Ball = { x: this.ball.x + this.ballErr.x + this.ball.vx * ahead, z: this.ball.z + this.ballErr.z + this.ball.vz * ahead, vx: this.ball.vx, vz: this.ball.vz };
    if (this.ballOwn >= 1) return now;
    let a: { tick: number; ball: Ball } | null = null;
    let b: { tick: number; ball: Ball } | null = null;
    for (const s of this.snaps) {
      if (!s.ball) continue;
      if (s.tick <= renderTick) a = { tick: s.tick, ball: s.ball };
      else if (!b) b = { tick: s.tick, ball: s.ball };
    }
    const from = a ?? b;
    if (!from) return now;
    const to = b ?? from;
    const f = to.tick > from.tick ? (renderTick - from.tick) / (to.tick - from.tick) : 0;
    const carry = b ? 0 : Math.min(EXTRAPOLATE_MAX_TICKS, Math.max(0, renderTick - from.tick)) / this.tickHz;
    const past = { x: from.ball.x + (to.ball.x - from.ball.x) * f + from.ball.vx * carry, z: from.ball.z + (to.ball.z - from.ball.z) * f + from.ball.vz * carry };
    const w = this.ballOwn * this.ballOwn * (3 - 2 * this.ballOwn);
    return { x: past.x + (now.x - past.x) * w, z: past.z + (now.z - past.z) * w, vx: to.ball.vx, vz: to.ball.vz };
  }

  /** Where body `id` is at `renderTick`: between the two snapshots around it, or carried on a little past the newest. */
  private blend(id: string, renderTick: number, name: string, mine: boolean, color: number): RenderBody {
    let a: { tick: number; b: SnapBody } | null = null;
    let b: { tick: number; b: SnapBody } | null = null;
    for (const s of this.snaps) {
      const sb = s.bodies.get(id);
      if (!sb) continue;
      if (s.tick <= renderTick) a = { tick: s.tick, b: sb };
      else if (!b) b = { tick: s.tick, b: sb };
    }
    const mk = (x: number, y: number, z: number, f: number, s: SnapBody): RenderBody => ({ id, name, x, y, z, vx: s.vx, vz: s.vz, facing: f, alive: s.alive, grounded: s.grounded, shoveCooldown: s.cd, color, mine, score: s.score, power: s.power, powerLeft: s.pl, dashCooldown: s.dc, carry: s.carry, team: s.team });
    if (a && b) {
      const k = (renderTick - a.tick) / (b.tick - a.tick);
      return mk(a.b.x + (b.b.x - a.b.x) * k, a.b.y + (b.b.y - a.b.y) * k, a.b.z + (b.b.z - a.b.z) * k, wrapAngle(a.b.facing + wrapAngle(b.b.facing - a.b.facing) * k), b.b);
    }
    if (a) {
      // Past the newest snapshot (the link stalled): carry on at the last speed for a short while, then hold.
      const ahead = Math.min(EXTRAPOLATE_MAX_TICKS, Math.max(0, renderTick - a.tick)) / this.tickHz;
      const s = a.b;
      return mk(s.x + (s.alive ? s.vx * ahead : 0), s.y, s.z + (s.alive ? s.vz * ahead : 0), s.facing, s);
    }
    const first = b!;
    return mk(first.b.x, first.b.y, first.b.z, first.b.facing, first.b);
  }
}
