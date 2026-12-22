import { type Ball, FLOOR_NAMES, LAYOUT_NAMES, type Floor, type Layout, pickFloor, pickLayout, DASH_COOLDOWN_TICKS, EVENT_DURATION_TICKS, powerTicks, createBot, createRound, DT, MAX_PLAYERS, SHOVE_COOLDOWN_TICKS, clockTicks, stepRound, wrapAngle, type Bot, type GameId, type Input, type Round, type RoundEvent } from '@starlight/party-sim';
import { FixedStep } from './fixedStep';
import { BEAN_HEX } from './palette';
import { gameInfo, GoalMemory, type PlayerView, type RoundView } from './games';
import { feedLines, resultsOf } from './present';
import { RoundLog } from './roundLog';
import type { DrawBody, HubState, HudState, Playable, PlayerRow, ResultsState, Screen } from './playable';

export type GamePhase = 'lobby' | 'countdown' | 'playing' | 'over';

/** Seconds of "3, 2, 1" before a round starts. */
export const COUNTDOWN_SECONDS = 3;

/** Where a body was drawn-relevant at the start of a tick; the view blends this with the current state. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  facing: number;
}

const posesOf = (r: Round): Pose[] => r.bodies.map((b) => ({ x: b.x, y: b.y, z: b.z, facing: b.facing }));

/** One round on this machine, with the local player and the countdown, restart and tick clock around it. */
export class LocalGame implements Playable {
  readonly you = 'you';
  round: Round;
  phase: GamePhase;
  countdown = COUNTDOWN_SECONDS;
  /** Grows with every new round, so the view knows to rebuild. */
  generation = 0;
  /** Bodies at the start of the latest tick. */
  prev: Pose[];
  private events: RoundEvent[] = [];
  private prevBall: Ball | null = null;
  private readonly goals = new GoalMemory();
  /** What happened in the round so far. */
  readonly log = new RoundLog();
  private readonly clock = new FixedStep(DT);

  readonly ids: readonly string[];
  private readonly colors: Map<string, number>;
  private readonly myName: string;
  private bots = new Map<string, Bot>();
  /** How everybody has done since this game was opened. */
  private readonly records = new Map<string, { wins: number; rounds: number; streak: number }>();

  /** `botCount` computer players join the local one (at most MAX_PLAYERS - 1). */
  /** `lobby`: start in the hub and wait for the player to press start (otherwise the countdown starts at once). */
  constructor(
    private readonly newSeed: () => number,
    botCount = 0,
    public game: GameId = 'collapse',
    lobby = false,
    private readonly onLeave: () => void = () => {},
    /** Bean colour of the local player (0..7), or -1 for the first. */
    myColor = -1,
    myName = 'Bạn',
  ) {
    this.myName = myName;
    this.phase = lobby ? 'lobby' : 'countdown';
    const n = Math.max(0, Math.min(MAX_PLAYERS - 1, Math.floor(botCount) || 0));
    this.ids = ['you', ...Array.from({ length: n }, (_, k) => `bot${k + 1}`)];
    this.round = this.makeRound();
    this.prev = posesOf(this.round);
    this.makeBots();
    // The player's colour first, then the others take the colours that are left.
    const mine = myColor >= 0 && myColor < BEAN_HEX.length ? myColor : 0;
    const rest = BEAN_HEX.map((_, c) => c).filter((c) => c !== mine);
    this.colors = new Map(this.ids.map((id, k) => [id, id === this.you ? mine : rest[(k - 1) % rest.length]]));
  }

  private makeRound(): Round {
    const seed = this.newSeed();
    return createRound(seed, this.ids, this.game, pickLayout(this.game, seed), pickFloor(this.game, seed));
  }

  private makeBots(): void {
    this.bots = new Map(this.ids.filter((id) => id !== this.you).map((id, k) => [id, createBot(id, this.round.seed * 31 + k)]));
  }

  restart(): void {
    this.round = this.makeRound();
    this.makeBots();
    this.prev = posesOf(this.round);
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this.events = [];
    this.prevBall = null;
    this.log.reset();
    this.clock.reset();
    this.generation++;
  }

  /** Advances by a frame. `read` gives the local player's keys for a tick (called once per tick that runs). */
  update(frameSec: number, read: () => Input): void {
    if (this.phase === 'countdown') {
      this.countdown -= Math.max(0, frameSec);
      if (this.countdown <= 0) {
        this.phase = 'playing';
        this.clock.reset();
      }
      return;
    }
    if (this.phase !== 'playing') return;
    const ticks = this.clock.advance(frameSec);
    for (let t = 0; t < ticks; t++) {
      this.prev = posesOf(this.round);
      this.prevBall = this.round.match && { ...this.round.match.ball };
      const inputs: Record<string, Partial<Input>> = { [this.you]: read() };
      for (const [id, bot] of this.bots) inputs[id] = bot.think(this.round);
      const now = stepRound(this.round, inputs);
      this.events.push(...now);
      this.goals.note(now, this.round.tick * DT);
      this.log.note(now, this.round.tick * DT, this.round.bodies);
      if (this.round.phase === 'over') {
        this.phase = 'over';
        this.score();
        break;
      }
    }
  }

  /** Counts the round in everybody's record (a round alone and a draw have no winner). */
  private score(): void {
    const places = this.round.placements;
    if (places.length < 2) return;
    const decided = places.some((p) => p.place > 1);
    for (const p of places) {
      const r = this.records.get(p.id) ?? { wins: 0, rounds: 0, streak: 0 };
      const won = decided && p.place === 1;
      this.records.set(p.id, { wins: r.wins + (won ? 1 : 0), rounds: r.rounds + 1, streak: won ? r.streak + 1 : 0 });
    }
  }

  get tiles(): Round['tiles'] {
    return this.round.tiles;
  }

  /** Bodies blended between the last two ticks, for drawing. */
  get bodies(): DrawBody[] {
    if (this.phase === 'lobby') return [];
    const a = this.alpha;
    return this.round.bodies.map((b, k) => {
      const p = this.prev[k];
      return {
        id: b.id,
        x: p.x + (b.x - p.x) * a,
        y: p.y + (b.y - p.y) * a,
        z: p.z + (b.z - p.z) * a,
        facing: wrapAngle(p.facing + wrapAngle(b.facing - p.facing) * a),
        vx: b.vx,
        vz: b.vz,
        alive: b.alive,
        grounded: b.grounded,
        shoveCooldown: b.shoveCooldown,
        mine: b.id === this.you,
        name: b.id === this.you ? this.myName : b.id.replace('bot', 'Bot '),
        color: this.colors.get(b.id) ?? 0,
        score: b.score,
        power: b.power,
        powerLeft: b.powerLeft,
        dashCooldown: b.dashCooldown,
        carry: b.carry,
        team: b.team,
      };
    });
  }

  get stars(): Round['stars'] {
    return this.round.stars;
  }

  get event(): Round['event'] {
    return this.round.event;
  }

  get bombLeft(): number {
    return Math.max(0, this.round.bomb.fuse);
  }

  get ball(): Ball | null {
    const b = this.phase === 'lobby' ? null : (this.round.match?.ball ?? null);
    if (!b) return null;
    const p = this.prevBall ?? b;
    const a = this.alpha;
    return { ...b, x: p.x + (b.x - p.x) * a, z: p.z + (b.z - p.z) * a };
  }

  get items(): Round['items'] {
    return this.round.items;
  }

  get roundTick(): number {
    return this.round.tick + (this.phase === 'playing' ? this.alpha : 0);
  }

  get screen(): Screen {
    return this.phase === 'lobby' ? 'hub' : this.phase === 'over' ? 'results' : this.phase;
  }

  // ---- actions ---------------------------------------------------------------------------------------------

  setCup(): void {}

  pick(game: GameId): void {
    if (this.phase === 'lobby') this.game = game;
  }

  /** The main button of the hub: start. */
  ready(): void {
    if (this.phase === 'lobby') this.restart();
  }

  again(): void {
    if (this.phase === 'over') this.restart();
  }

  toHub(): void {
    if (this.phase !== 'over') return;
    this.phase = 'lobby';
    this.events = [];
    this.generation++;
  }

  leave(): void {
    this.onLeave();
  }

  takeNotices(): string[] {
    return [];
  }

  // ---- what the screens show ---------------------------------------------------------------------------------

  private roundView(): RoundView {
    const r = this.round;
    const players: PlayerView[] = r.bodies.map((b) => ({ id: b.id, name: b.id === this.you ? this.myName : b.id.replace('bot', 'Bot '), alive: b.alive, score: b.score, mine: b.id === this.you, color: this.colors.get(b.id) ?? 0, carry: b.carry, team: b.team }));
    const clock = clockTicks(this.game);
    return {
      phase: this.phase === 'lobby' ? 'countdown' : this.phase === 'over' ? 'over' : this.phase,
      players,
      roundSec: r.tick * DT,
      timeLeftSec: clock !== null ? Math.max(0, (clock - r.tick) * DT) : null,
      bombSec: r.bomb.fuse > 0 ? r.bomb.fuse * DT : null,
      goals: r.match?.goals ?? null,
      goal: this.goals.view(r.tick * DT, (id) => players.find((p) => p.id === id)?.name ?? ''),
      placements: r.placements,
      spectator: false,
      myKos: this.log.tally(this.you).kos,
    };
  }

  hub(): HubState {
    const players: PlayerRow[] = this.ids.map((id, k) => ({
      id,
      name: id === this.you ? this.myName : id.replace('bot', 'Bot '),
      ready: id !== this.you || this.phase !== 'lobby' ? true : false,
      host: id === this.you,
      spectator: false,
      away: false,
      mine: id === this.you,
      bot: id !== this.you,
      colorIndex: this.colors.get(id) ?? k,
      pts: 0,
      ...(this.records.get(id) ?? { wins: 0, rounds: 0, streak: 0 }),
      pingMs: null,
    }));
    return {
      mode: 'local',
      roomCode: null,
      inviteLink: null,
      status: 'online',
      pingMs: null,
      players,
      maxPlayers: MAX_PLAYERS,
      selected: this.game,
      canPick: true,
      meReady: false,
      canReady: true,
      readyCount: this.ids.length - 1,
      needCount: this.ids.length,
      readyLabel: 'Bắt đầu',
      cup: { done: 0, total: 0, canSet: false },
    };
  }

  hud(): HudState {
    const def = gameInfo(this.game);
    const v = this.roundView();
    const me = this.round.bodies.find((b) => b.id === this.you);
    return {
      game: this.game,
      phase: this.phase === 'countdown' ? 'countdown' : 'playing',
      countdown: this.countdown,
      top: def.top(v),
      board: def.board(v),
      standing: def.standing(v),
      feed: feedLines(def, this.log, v),
      round: '',
      banner: this.phase === 'countdown' ? def.intro?.(v) || def.blurb : def.banner(v),
      shoveReady: me ? 1 - me.shoveCooldown / SHOVE_COOLDOWN_TICKS : 1,
      dashReady: me ? 1 - me.dashCooldown / DASH_COOLDOWN_TICKS : 1,
      event: { kind: this.round.event.kind, frac: this.round.event.left / EVENT_DURATION_TICKS, dir: this.round.event.dir },
      mapName: `${LAYOUT_NAMES[this.round.layout as Layout]} · ${FLOOR_NAMES[this.round.floor as Floor]}`,
      power: me?.power ?? 0,
      powerFrac: me ? me.powerLeft / powerTicks(me.power) : 0,
      hint: def.hint,
      status: 'online',
      pingMs: null,
      spectating: false,
    };
  }

  results(): ResultsState {
    return { ...resultsOf(gameInfo(this.game), this.roundView(), this.log), canAgain: true, canContinue: false, cup: null };
  }

  /** How far toward the next tick the clock is, for blending `prev` with the current state. */
  get alpha(): number {
    return this.phase === 'playing' ? this.clock.alpha : 1;
  }

  /** What happened since the last call, for sound and effects. */
  takeEvents(): RoundEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
