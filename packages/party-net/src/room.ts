import { createRound, FLOORS, LAYOUTS, pickFloor, pickLayout, type Floor, type Layout, GAME_IDS, MAX_PLAYERS, NO_INPUT, stepRound, TICK_HZ, type GameId, type Input, type Placement, type Round, type RoundEvent } from '@starlight/party-sim';
import {
  BEAN_COLOR_COUNT,
  cleanName,
  mm,
  parseClientMessage,
  PROTOCOL_VERSION,
  SNAPSHOT_EVERY_TICKS,
  type ClientMessage,
  type ErrorCode,
  type Phase,
  type PublicRoomInfo,
  type RosterEntry,
  type ServerMessage,
  type WireBody,
  type WireInput,
} from './protocol';

export interface RoomOptions {
  /** Hands a raw message to a connection. The room never touches a socket. */
  send: (connId: string, raw: string) => void;
  /** Asks the transport to close a connection. */
  close?: (connId: string, reason: string) => void;
  /** A seed for a new round. */
  newSeed: () => number;
  /** A fresh secret a client can use to take its player back after a dropped connection. */
  newToken: () => string;
  /** Judge shoves where the shover saw the target (default on). */
  lagComp?: boolean;
  countdownTicks?: number;
  resultsTicks?: number;
  /** Ticks a player may be disconnected or away before they are dropped. */
  graceTicks?: number;
}

/** Ticks of "3, 2, 1". */
export const COUNTDOWN_TICKS = 3 * TICK_HZ;
/** Ticks the results stay on screen. */
export const RESULTS_TICKS = 5 * TICK_HZ;
/** Ticks a player may be disconnected before they are dropped (5 s). */
export const GRACE_TICKS = 5 * TICK_HZ;
/** Inputs a player's queue must hold before the server starts using them (the jitter buffer). */
export const INPUT_BUFFER = 1;
/** A queue longer than this is cut back, the oldest inputs merged away. */
export const INPUT_QUEUE_MAX = 5;
/** The length a cut-back queue is brought to. */
export const INPUT_CATCHUP_TO = 2;
/** When an input is missing, the last one is reused for at most this many ticks, then keys count as released. */
export const STARVE_REUSE_TICKS = 5;
/** Furthest back, in ticks, a shove is judged against where the target was. */
export const LAG_COMP_MAX_TICKS = 3;
/** Messages a connection may send in a burst, and how many it earns back each tick. */
const BUCKET_CAPACITY = 120;
const BUCKET_REFILL_PER_TICK = 3;
/** A connection that goes over the limit this many times is closed. */
const STRIKE_LIMIT = 60;
/** Most connections that may be watching or playing. */
const MAX_CONNECTIONS = 16;
/** Records and pings go out at most this often, ticks. */
const PEOPLE_EVERY_TICKS = TICK_HZ;
/** A ping is news once it moved this much, ms. */
const PING_NEWS_MS = 8;

interface Player {
  id: string;
  name: string;
  connId: string | null;
  token: string;
  ready: boolean;
  /** The client said its tab is hidden. */
  away: boolean;
  /** Ticks disconnected or away. */
  awayTicks: number;
  spectator: boolean;
  color: number;
  /** Dropped from the room mid-round: the body stays (keys released) until the round ends. */
  gone: boolean;
  queue: WireInput[];
  primed: boolean;
  starve: number;
  /** Highest input sequence received. */
  lastSeq: number;
  /** Last input sequence used by the simulation. */
  ack: number;
  lastInput: Input;
  seen: number;
  /** Their record in this room, and the round trip they reported last (ms, 0 unknown). */
  wins: number;
  rounds: number;
  streak: number;
  ping: number;
}

interface Conn {
  id: string;
  playerId: string | null;
  tokens: number;
  strikes: number;
}

export interface RoomStats {
  messagesIn: number;
  rejected: number;
  rateLimited: number;
  inputsUsed: number;
  inputsStarved: number;
  inputsMerged: number;
  inputsDuplicate: number;
  snapshotsSent: number;
  shovesLagCompensated: number;
}

/**
 * The server side of a party: lobby, countdown, round, results, and the players' connections. Transport-agnostic and
 * driven from outside: call `tick()` at TICK_HZ and feed raw messages to `receive`. Time is counted in ticks only, so a
 * test can run minutes in milliseconds.
 */
export class PartyRoom {
  phase: Phase = 'lobby';
  /** Ticks since the room was made. */
  tickNo = 0;
  round: Round | null = null;
  /** Ticks left in the countdown or the results. */
  left = 0;
  /** The game of the next (or current) round; the host changes it in the lobby. */
  game: GameId = 'collapse';
  /** The cup: rounds in all (0: none), rounds played, and points by player. */
  cupTotal = 0;
  cupDone = 0;
  private cupPts = new Map<string, number>();
  readonly players = new Map<string, Player>();
  readonly stats: RoomStats = { messagesIn: 0, rejected: 0, rateLimited: 0, inputsUsed: 0, inputsStarved: 0, inputsMerged: 0, inputsDuplicate: 0, snapshotsSent: 0, shovesLagCompensated: 0 };
  private readonly conns = new Map<string, Conn>();
  private nextPlayer = 0;
  /** Listed in the public room list (set by whoever joined first). */
  isPublic = false;
  private placements: Placement[] = [];
  private pending: RoundEvent[] = [];
  /** The records changed since they were last sent, and when that was. */
  private peopleNew = false;
  private peopleAt = -Infinity;
  /** Positions after each recent tick, for lag compensation: tick -> body id -> position. */
  private history = new Map<number, Map<string, { x: number; z: number }>>();
  private readonly lagComp: boolean;
  private readonly countdownTicks: number;
  private readonly resultsTicks: number;
  private readonly graceTicks: number;

  constructor(private readonly opts: RoomOptions) {
    this.lagComp = opts.lagComp ?? true;
    this.countdownTicks = opts.countdownTicks ?? COUNTDOWN_TICKS;
    this.resultsTicks = opts.resultsTicks ?? RESULTS_TICKS;
    this.graceTicks = opts.graceTicks ?? GRACE_TICKS;
  }

  /** Connections currently open (players and watchers). */
  get connectionCount(): number {
    return this.conns.size;
  }

  // ---- connections -------------------------------------------------------------------------------------------

  /** A new connection arrived. It is not a player until it says hello. */
  open(connId: string): void {
    if (this.conns.size >= MAX_CONNECTIONS) {
      this.reject(connId, 'full', 'Phòng đã đầy');
      return;
    }
    this.conns.set(connId, { id: connId, playerId: null, tokens: BUCKET_CAPACITY, strikes: 0 });
  }

  /** The connection is gone (the transport noticed). Its player is kept for the grace period. */
  close(connId: string): void {
    const c = this.conns.get(connId);
    if (!c) return;
    this.conns.delete(connId);
    const p = c.playerId ? this.players.get(c.playerId) : undefined;
    if (p && p.connId === connId) {
      p.connId = null;
      p.awayTicks = 0;
    }
  }

  /** One raw message from a connection. */
  receive(connId: string, raw: string): void {
    const c = this.conns.get(connId);
    if (!c) return;
    this.stats.messagesIn++;
    if (c.tokens <= 0) {
      this.stats.rateLimited++;
      if (++c.strikes > STRIKE_LIMIT) this.kick(connId, 'rate-limit', 'Gửi quá nhanh');
      return;
    }
    c.tokens--;
    const m = parseClientMessage(raw);
    if (!m) {
      this.stats.rejected++;
      if (++c.strikes > STRIKE_LIMIT) this.kick(connId, 'bad-message', 'Tin nhắn không hợp lệ');
      return;
    }
    this.handle(c, m);
  }

  private handle(c: Conn, m: ClientMessage): void {
    if (m.t === 'hello') return this.onHello(c, m);
    const p = c.playerId ? this.players.get(c.playerId) : undefined;
    if (m.t === 'ping') {
      this.sendTo(c.id, { t: 'pong', c: m.c, tick: this.tickNo });
      if (p && m.rtt !== undefined && Math.abs(m.rtt - p.ping) >= PING_NEWS_MS) {
        p.ping = m.rtt;
        this.peopleNew = true;
      }
      return;
    }
    if (!p || p.connId !== c.id) return;
    if (m.t === 'ready') {
      if (p.spectator || (this.phase !== 'lobby' && this.phase !== 'countdown')) return;
      p.ready = m.on;
      if (!m.on && this.phase === 'countdown') this.cancelCountdown();
    } else if (m.t === 'pick') {
      if (this.phase !== 'lobby' || this.hostId() !== p.id || this.cupDone > 0 || !GAME_IDS.includes(m.game) || m.game === this.game) return;
      this.game = m.game;
      // A different game is a different promise: everyone says ready again.
      for (const q of this.players.values()) q.ready = false;
    } else if (m.t === 'cup') {
      if (this.phase !== 'lobby' || this.hostId() !== p.id || this.cupDone > 0 || m.rounds === this.cupTotal) return;
      this.cupTotal = m.rounds;
      this.cupPts.clear();
      for (const q of this.players.values()) q.ready = false;
    } else if (m.t === 'away') {
      p.away = m.on;
      if (!m.on) p.awayTicks = 0;
    } else if (m.t === 'input') {
      p.seen = m.seen;
      const ins = [...m.ins].sort((a, b) => a.seq - b.seq);
      for (const i of ins) {
        if (i.seq <= p.lastSeq) {
          this.stats.inputsDuplicate++;
          continue;
        }
        p.lastSeq = i.seq;
        p.queue.push(i);
      }
      while (p.queue.length > INPUT_QUEUE_MAX * 2) {
        const dropped = p.queue.shift()!;
        if (dropped.shove && p.queue[0]) p.queue[0].shove = true;
        if (dropped.dash && p.queue[0]) p.queue[0].dash = true;
      }
    }
  }

  private onHello(c: Conn, m: Extract<ClientMessage, { t: 'hello' }>): void {
    if (c.playerId) return;
    if (m.v !== PROTOCOL_VERSION) return this.kick(c.id, 'version', 'Phiên bản không khớp');
    let p = m.resume ? [...this.players.values()].find((q) => q.token === m.resume && !q.gone) : undefined;
    const resumed = !!p;
    if (p) {
      if (p.connId && p.connId !== c.id) this.kick(p.connId, 'bad-message', 'Kết nối mới thay thế');
      p.connId = c.id;
      p.awayTicks = 0;
      p.away = false;
    } else {
      this.nextPlayer++;
      const active = [...this.players.values()].filter((q) => !q.spectator && !q.gone).length;
      p = {
        id: `p${this.nextPlayer}`,
        name: cleanName(m.name) || `Người chơi ${this.nextPlayer}`,
        connId: c.id,
        token: this.opts.newToken(),
        ready: false,
        away: false,
        awayTicks: 0,
        spectator: this.phase !== 'lobby' || active >= MAX_PLAYERS,
        color: this.freeColor(m.color),
        gone: false,
        queue: [],
        primed: false,
        starve: 0,
        lastSeq: -1,
        ack: -1,
        lastInput: { ...NO_INPUT },
        seen: 0,
        wins: 0,
        rounds: 0,
        streak: 0,
        ping: 0,
      };
      this.players.set(p.id, p);
      if (this.players.size === 1) this.isPublic = m.pub === true;
    }
    c.playerId = p.id;
    this.sendTo(c.id, { t: 'welcome', v: PROTOCOL_VERSION, id: p.id, tickHz: TICK_HZ, tick: this.tickNo, resume: p.token, resumed });
    this.sendSnapshot(c.id);
    this.sendTo(c.id, this.people());
    this.peopleNew = true;
  }

  private reject(connId: string, code: ErrorCode, msg: string): void {
    this.sendTo(connId, { t: 'error', code, msg });
    this.opts.close?.(connId, code);
  }

  private kick(connId: string, code: ErrorCode, msg: string): void {
    this.reject(connId, code, msg);
    this.close(connId);
  }

  // ---- the clock ---------------------------------------------------------------------------------------------

  /** Advances the room by one tick (call TICK_HZ times a second). */
  tick(): void {
    this.tickNo++;
    for (const c of this.conns.values()) c.tokens = Math.min(BUCKET_CAPACITY, c.tokens + BUCKET_REFILL_PER_TICK);

    for (const p of [...this.players.values()]) {
      if (p.gone) continue;
      if (p.connId === null || p.away) {
        if (++p.awayTicks > this.graceTicks) this.drop(p);
      }
    }

    if (this.phase === 'lobby') this.tickLobby();
    else if (this.phase === 'countdown') {
      if (--this.left <= 0) this.startPlaying();
    } else if (this.phase === 'playing') this.tickPlaying();
    else if (--this.left <= 0) this.endResults();

    if (this.tickNo % SNAPSHOT_EVERY_TICKS === 0) this.broadcastSnapshot();
    if (this.peopleNew && this.tickNo - this.peopleAt >= PEOPLE_EVERY_TICKS) this.broadcastPeople();
  }

  /** A player is out of the room for good (away too long). */
  private drop(p: Player): void {
    const connId = p.connId;
    if (this.round && !p.spectator) {
      p.gone = true;
      p.connId = null;
    } else this.players.delete(p.id);
    if (connId) {
      this.opts.close?.(connId, 'away');
      this.close(connId);
    }
  }

  private eligible(): Player[] {
    return [...this.players.values()].filter((p) => !p.spectator && !p.gone && p.connId !== null && !p.away);
  }

  private tickLobby(): void {
    const e = this.eligible();
    if (e.length === 0 || !e.every((p) => p.ready)) return;
    // Whoever is not ready to play (away) watches this round.
    for (const p of this.players.values()) if (!e.includes(p)) p.spectator = true;
    const seed = this.opts.newSeed();
    this.round = createRound(seed, e.map((p) => p.id), this.game, pickLayout(this.game, seed), pickFloor(this.game, seed));
    this.placements = [];
    this.history.clear();
    this.phase = 'countdown';
    this.left = this.countdownTicks;
  }

  private cancelCountdown(): void {
    this.round = null;
    this.phase = 'lobby';
    this.left = 0;
    for (const p of this.players.values()) if (p.spectator && !p.gone) p.spectator = false;
  }

  private startPlaying(): void {
    this.phase = 'playing';
    for (const p of this.players.values()) {
      // Inputs sent before the round are thrown away; saying so keeps the client from replaying them on the new round.
      p.ack = p.lastSeq;
      p.queue = [];
      p.primed = false;
      p.starve = 0;
    }
    this.record();
  }

  private record(): void {
    if (!this.round) return;
    this.history.set(this.tickNo, new Map(this.round.bodies.map((b) => [b.id, { x: b.x, z: b.z }])));
    this.history.delete(this.tickNo - 24);
  }

  /** The input to use for a player this tick: the oldest queued one, once the buffer has filled. */
  private consume(p: Player): Input {
    if (p.connId === null || p.away || p.gone) return NO_INPUT;
    const q = p.queue;
    if (q.length > INPUT_QUEUE_MAX) {
      let shove = false;
      let dash = false;
      while (q.length > INPUT_CATCHUP_TO) {
        const old = q.shift()!; // always take it out: `shove || q.shift()` would stop emptying once shove is true
        if (old.shove) shove = true;
        if (old.dash) dash = true;
        this.stats.inputsMerged++;
      }
      if (shove) q[0].shove = true;
      if (dash) q[0].dash = true;
    }
    if (!p.primed && q.length >= INPUT_BUFFER) p.primed = true;
    if (p.primed && q.length > 0) {
      const e = q.shift()!;
      p.ack = e.seq;
      p.starve = 0;
      p.lastInput = { mx: e.mx, mz: e.mz, shove: e.shove, dash: e.dash };
      this.stats.inputsUsed++;
      return p.lastInput;
    }
    if (!p.primed) return NO_INPUT;
    this.stats.inputsStarved++;
    if (++p.starve > STARVE_REUSE_TICKS) {
      p.primed = false;
      return NO_INPUT;
    }
    return { ...p.lastInput, shove: false, dash: false };
  }

  private tickPlaying(): void {
    const round = this.round;
    if (!round) return;
    const inputs: Record<string, Input> = {};
    for (const b of round.bodies) {
      const p = this.players.get(b.id);
      inputs[b.id] = p ? this.consume(p) : NO_INPUT;
    }
    const ev = stepRound(round, inputs, this.lagComp ? { targetPose: (s, t) => this.pose(s, t) } : {});
    this.pending.push(...ev);
    this.record();
    if (round.phase === 'over') {
      this.placements = round.placements;
      this.scoreCup(round.placements);
      this.scorePeople(round.placements);
      this.phase = 'results';
      this.left = this.resultsTicks;
    }
  }

  /** Where `target` was when `shooter` looked (lag compensation), or undefined for where it is now. */
  private pose(shooter: string, target: string): { x: number; z: number } | undefined {
    const p = this.players.get(shooter);
    if (!p) return undefined;
    const last = this.tickNo - 1;
    const seen = Math.max(last - LAG_COMP_MAX_TICKS, Math.min(last, p.seen));
    if (seen >= last) return undefined;
    const at = this.history.get(seen)?.get(target);
    if (at) this.stats.shovesLagCompensated++;
    return at;
  }

  /** A round of a cup is worth (players - place + 1) points; places that tie share them. */
  private scoreCup(places: readonly Placement[]): void {
    if (this.cupTotal === 0) return;
    for (const pl of places) this.cupPts.set(pl.id, (this.cupPts.get(pl.id) ?? 0) + places.length - pl.place + 1);
    this.cupDone++;
  }

  /** Counts the round in everybody's record. A round alone has no winner, and neither has a draw. */
  private scorePeople(places: readonly Placement[]): void {
    if (places.length < 2) return;
    const decided = places.some((pl) => pl.place > 1);
    for (const pl of places) {
      const p = this.players.get(pl.id);
      if (!p) continue;
      p.rounds++;
      if (decided && pl.place === 1) {
        p.wins++;
        p.streak++;
      } else p.streak = 0;
    }
    this.peopleNew = true;
  }

  private endResults(): void {
    // A cup goes on with the next game in turn, and starts over after its last round.
    if (this.cupTotal > 0) {
      if (this.cupDone >= this.cupTotal) {
        this.cupDone = 0;
        this.cupPts.clear();
      }
      this.game = GAME_IDS[(GAME_IDS.indexOf(this.game) + 1) % GAME_IDS.length];
    }
    this.round = null;
    this.phase = 'lobby';
    this.left = 0;
    this.pending = [];
    for (const p of [...this.players.values()]) {
      if (p.gone) {
        this.players.delete(p.id);
        continue;
      }
      p.ready = false;
      p.queue = [];
      p.primed = false;
    }
    let active = 0;
    for (const p of this.players.values()) if (!p.spectator) active++;
    for (const p of this.players.values()) {
      if (p.spectator && active < MAX_PLAYERS) {
        p.spectator = false;
        active++;
      }
    }
  }

  // ---- snapshots ---------------------------------------------------------------------------------------------

  /** The first player still here: they choose the game. */
  hostId(): string | null {
    for (const p of this.players.values()) if (!p.gone && p.connId !== null) return p.id;
    return null;
  }

  /** The colour asked for if no one here has it, else the first one no one has. */
  private freeColor(want: number | undefined): number {
    const used = new Set([...this.players.values()].filter((q) => !q.gone).map((q) => q.color));
    if (want !== undefined && !used.has(want)) return want;
    for (let c = 0; c < BEAN_COLOR_COUNT; c++) if (!used.has(c)) return c;
    return this.nextPlayer % BEAN_COLOR_COUNT;
  }

  /** What the public list shows, or null when the room is not listed or empty. */
  publicInfo(code: string): PublicRoomInfo | null {
    if (!this.isPublic) return null;
    const present = [...this.players.values()].filter((p) => !p.gone && p.connId !== null);
    if (present.length === 0) return null;
    const host = this.hostId();
    return { code, game: this.game, players: present.filter((p) => !p.spectator).length, max: MAX_PLAYERS, inRound: this.phase !== 'lobby', host: (host && this.players.get(host)?.name) || '' };
  }

  private roster(): RosterEntry[] {
    const host = this.hostId();
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, ready: p.ready, away: p.away || p.connId === null || p.gone, spectator: p.spectator, host: p.id === host, pts: this.cupPts.get(p.id) ?? 0, color: p.color }));
  }

  private snapshotBase(): Extract<ServerMessage, { t: 'snap' }> {
    const r = this.round;
    const bodies: WireBody[] = r
      ? r.bodies.map((b) => [b.id, mm(b.x), mm(b.y), mm(b.z), mm(b.vx), mm(b.vy), mm(b.vz), mm(b.facing), (b.alive ? 1 : 0) | (b.grounded ? 2 : 0) | (b.carry ? 4 : 0) | (b.team < 0 ? 0 : b.team === 0 ? 8 : 24), b.shoveCooldown, b.score, b.power, b.powerLeft, b.dashCooldown])
      : [];
    const tiles: number[] = [];
    if (r) for (const t of r.tiles) tiles.push((t.state === 'solid' ? 0 : t.state === 'shaking' ? 1 : 2) + 3 * t.kind + 9 * (t.owner + 1), t.state === 'shaking' ? t.timer : t.state === 'solid' ? t.dwell : 0);
    const stars: number[] = [];
    if (r) for (const st of r.stars) stars.push(mm(st.x), mm(st.z));
    const items: number[] = [];
    if (r) for (const it of r.items) items.push(it.kind, mm(it.x), mm(it.z));
    const msg: Extract<ServerMessage, { t: 'snap' }> = { t: 'snap', tick: this.tickNo, phase: this.phase, game: this.game, rt: r ? r.tick : 0, stars, items, rev: r ? [r.event.kind, r.event.left, r.event.dir] : [0, 0, 0], bomb: r ? Math.max(0, r.bomb.fuse) : 0, ball: r?.match ? [mm(r.match.ball.x), mm(r.match.ball.z), mm(r.match.ball.vx), mm(r.match.ball.vz), r.match.last] : [], goals: r?.match ? [...r.match.goals] : [], cup: [this.cupDone, this.cupTotal], map: r ? [LAYOUTS.indexOf(r.layout as Layout), FLOORS.indexOf(r.floor as Floor)] : [0, 0], left: this.left, ack: 0, roster: this.roster(), bodies, tiles, ev: this.pending };
    if (this.phase === 'results') msg.place = this.placements;
    return msg;
  }

  private sendSnapshot(connId: string): void {
    const c = this.conns.get(connId);
    const p = c?.playerId ? this.players.get(c.playerId) : undefined;
    const base = this.snapshotBase();
    base.ack = Math.max(0, p?.ack ?? 0);
    base.ev = [];
    this.opts.send(connId, JSON.stringify(base));
    this.stats.snapshotsSent++;
  }

  private broadcastSnapshot(): void {
    if (this.conns.size === 0) {
      this.pending = [];
      return;
    }
    const base = this.snapshotBase();
    for (const c of this.conns.values()) {
      const p = c.playerId ? this.players.get(c.playerId) : undefined;
      if (!p) continue;
      this.opts.send(c.id, JSON.stringify({ ...base, ack: Math.max(0, p.ack) }));
      this.stats.snapshotsSent++;
    }
    this.pending = [];
  }

  private people(): ServerMessage {
    return { t: 'people', list: [...this.players.values()].filter((p) => !p.gone).map((p) => [p.id, p.wins, p.rounds, p.streak, p.ping]) };
  }

  private broadcastPeople(): void {
    this.peopleNew = false;
    this.peopleAt = this.tickNo;
    const m = this.people();
    for (const c of this.conns.values()) if (c.playerId) this.sendTo(c.id, m);
  }

  private sendTo(connId: string, m: ServerMessage): void {
    this.opts.send(connId, JSON.stringify(m));
  }
}
