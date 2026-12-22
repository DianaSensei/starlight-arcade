import { type Ball, FLOOR_NAMES, GAME_IDS, FLOORS, LAYOUT_NAMES, LAYOUTS, DASH_COOLDOWN_TICKS, EVENT_DURATION_TICKS, powerTicks, MAX_PLAYERS, SHOVE_COOLDOWN_TICKS, clockTicks, TICK_HZ, type GameId, type Input, type Item, type RoundEvent, type Star, type Tile } from '@starlight/party-sim';
import type { PartyClient, RenderState } from '@starlight/party-net';
import { gameInfo, GoalMemory, type PlayerView, type RoundView } from './games';
import { feedLines, resultsOf } from './present';
import { RoundLog } from './roundLog';
import type { DrawBody, HubState, HudState, LiveEvent, Playable, PlayerRow, ResultsState, Screen } from './playable';

export interface OnlineOptions {
  /** Shown in the hub so players can tell each other which room to join. */
  roomCode?: string | null;
  inviteLink?: string | null;
  /** Names of computer players (the in-page simulation), shown with a robot tag. */
  botNames?: () => ReadonlySet<string>;
  onLeave?: () => void;
}

/**
 * A game on a server (or a simulated one), seen through a PartyClient. `step` drives whatever feeds the client for one
 * frame: for a real socket it calls `client.update`; the in-page simulation also advances its own world.
 */
export class OnlineGame implements Playable {
  generation = 0;
  private state: RenderState;
  private ids = '';
  private phase: RenderState['phase'] = 'lobby';
  private notices: string[] = [];
  private readonly goals = new GoalMemory();
  /** What happened in the round so far. */
  readonly log = new RoundLog();
  /** Cup points before the round, to show what it added. */
  private ptsBefore = new Map<string, number>();
  private known = new Map<string, string>();
  /** Every id this player had here: a new one comes with each reconnection. */
  private readonly mine = new Set<string>();
  private knownGame: GameId | null = null;
  private knownStatus: RenderState['status'] = 'connecting';
  private resultsAtTick = -1;
  /** The results of the round that just ended, kept on screen after the room is back in the lobby until this player moves on. */
  private latched: ResultsState | null = null;

  constructor(
    readonly client: PartyClient,
    private readonly step: (frameSec: number, read: () => Input) => void,
    private readonly opts: OnlineOptions = {},
  ) {
    this.state = client.view();
  }

  get game(): GameId {
    return this.state.game;
  }

  get stars(): readonly Star[] {
    return this.state.stars;
  }

  get event(): LiveEvent {
    return this.state.event;
  }

  get bombLeft(): number {
    return this.state.bombLeft;
  }

  get ball(): Ball | null {
    return this.state.ball;
  }

  get items(): readonly Item[] {
    return this.state.items;
  }

  get roundTick(): number {
    return this.state.roundTick;
  }

  get tiles(): readonly Tile[] {
    return this.state.tiles;
  }

  get bodies(): readonly DrawBody[] {
    return this.state.bodies;
  }

  get screen(): Screen {
    const p = this.state.phase;
    if (p === 'lobby') return this.latched ? 'results' : 'hub';
    return p === 'results' ? 'results' : p;
  }

  update(frameSec: number, read: () => Input): void {
    this.step(frameSec, read);
    const s = this.client.view();
    this.state = s;
    const ids = s.bodies.map((b) => b.id).join(',');
    // A new round (or a different set of players) means new meshes; the floor starts whole again.
    const fresh = s.phase !== this.phase && (s.phase === 'countdown' || s.phase === 'lobby');
    if (ids !== this.ids || fresh) this.generation++;
    this.ids = ids;
    if (s.phase === 'countdown' && this.phase !== 'countdown') this.log.reset();
    if (s.phase === 'countdown' || s.phase === 'playing') this.ptsBefore = new Map(s.roster.map((r) => [r.id, r.pts]));
    if (s.phase === 'results' && this.phase !== 'results') this.resultsAtTick = s.serverTick;
    this.phase = s.phase;
    if (s.phase === 'results') this.latched = this.buildResults();
    else if (s.phase !== 'lobby') this.latched = null;
    this.watch(s);
  }

  /** Turns changes in the room into short messages. */
  private watch(s: RenderState): void {
    if (s.me) this.mine.add(s.me);
    const now = new Map(s.roster.map((r) => [r.id, r.name]));
    if (this.known.size > 0 || s.roster.length > 1) {
      for (const [id, name] of now) if (!this.known.has(id) && id !== s.me) this.notices.push(`${name} vào phòng`);
      for (const [id, name] of this.known) if (!now.has(id) && !this.mine.has(id)) this.notices.push(`${name} rời phòng`);
    }
    this.known = now;
    // In a cup the next game comes by itself, and the results say which.
    const picked = this.knownGame !== null && s.game !== this.knownGame && s.phase === 'lobby' && s.cup.done === 0;
    if (picked) this.notices.push(`Chủ phòng chọn «${gameInfo(s.game).name}»`);
    this.knownGame = s.game;
    if (s.status !== this.knownStatus) {
      if (s.status === 'reconnecting') {
        this.notices.push('Mất kết nối, đang nối lại…');
        this.log.miss();
      } else if (s.status === 'online' && this.knownStatus === 'reconnecting') this.notices.push('Đã nối lại');
      this.knownStatus = s.status;
    }
  }

  takeEvents(): RoundEvent[] {
    const events = this.client.takeEvents();
    const sec = this.state.roundTick / TICK_HZ;
    this.goals.note(events, sec);
    if (this.state.phase === 'playing' || events.length > 0) this.log.note(events, sec, this.state.bodies);
    return events;
  }

  takeNotices(): string[] {
    const n = this.notices;
    this.notices = [];
    return n;
  }

  pick(game: GameId): void {
    this.client.pickGame(game);
  }

  setCup(rounds: number): void {
    this.client.setCup(rounds);
  }

  ready(): void {
    const me = this.state.roster.find((r) => r.id === this.state.me);
    this.client.setReady(!(me?.ready ?? false));
  }

  again(): void {}

  /** Online: moves on from the results to the lobby. */
  toHub(): void {
    this.latched = null;
  }

  leave(): void {
    this.opts.onLeave?.();
  }

  // ---- what the screens show -------------------------------------------------------------------------------

  private roundView(): RoundView {
    const s = this.state;
    const clock = clockTicks(s.game);
    const players: PlayerView[] = s.bodies.map((b) => ({ id: b.id, name: b.name, alive: b.alive, score: b.score, mine: b.mine, color: b.color, carry: b.carry, team: b.team }));
    return {
      phase: s.phase === 'results' ? 'over' : s.phase === 'countdown' ? 'countdown' : 'playing',
      players,
      roundSec: s.phase === 'playing' ? s.roundTick / TICK_HZ : null,
      timeLeftSec: clock !== null && s.phase === 'playing' ? Math.max(0, (clock - s.roundTick) / TICK_HZ) : null,
      bombSec: s.bombLeft > 0 ? s.bombLeft / TICK_HZ : null,
      goals: s.game === 'soccer' ? s.goals : null,
      goal: this.goals.view(s.roundTick / TICK_HZ, (id) => players.find((p) => p.id === id)?.name ?? ''),
      placements: s.placements,
      spectator: s.spectator,
      myKos: s.me ? this.log.tally(s.me).kos : 0,
    };
  }

  hub(): HubState {
    const s = this.state;
    const bots = this.opts.botNames?.() ?? new Set<string>();
    let color = 0;
    const players: PlayerRow[] = s.roster.map((r) => ({
      id: r.id,
      name: r.name,
      ready: r.ready,
      host: r.host,
      spectator: r.spectator,
      away: r.away,
      mine: r.id === s.me,
      bot: bots.has(r.name),
      colorIndex: r.spectator ? -1 : (r.color ?? color++),
      pts: r.pts,
      wins: s.people.get(r.id)?.wins ?? 0,
      rounds: s.people.get(r.id)?.rounds ?? 0,
      streak: s.people.get(r.id)?.streak ?? 0,
      pingMs: bots.has(r.name) ? null : (s.people.get(r.id)?.pingMs ?? null),
    }));
    const playing = players.filter((p) => !p.spectator && !p.away);
    const me = s.roster.find((r) => r.id === s.me);
    return {
      mode: 'online',
      roomCode: this.opts.roomCode ?? null,
      inviteLink: this.opts.inviteLink ?? null,
      status: s.status,
      pingMs: s.rttMs > 0 ? s.rttMs : null,
      players,
      maxPlayers: MAX_PLAYERS,
      selected: s.game,
      canPick: s.host && s.status === 'online' && s.cup.done === 0,
      meReady: me?.ready ?? false,
      canReady: !!me && !me.spectator && s.status === 'online',
      readyCount: playing.filter((p) => p.ready).length,
      needCount: playing.length,
      readyLabel: me?.ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng',
      cup: { done: s.cup.done, total: s.cup.total, canSet: s.host && s.status === 'online' && s.cup.done === 0 },
    };
  }

  hud(): HudState {
    const s = this.state;
    const def = gameInfo(s.game);
    const v = this.roundView();
    const me = s.bodies.find((b) => b.mine);
    return {
      game: s.game,
      phase: s.phase === 'countdown' ? 'countdown' : 'playing',
      countdown: s.leftTicks / TICK_HZ,
      top: def.top(v),
      board: def.board(v),
      standing: s.spectator ? null : def.standing(v),
      feed: feedLines(def, this.log, v),
      round: s.cup.total > 0 ? `Vòng ${Math.min(s.cup.total, s.cup.done + 1)}/${s.cup.total}` : '',
      banner: s.phase === 'countdown' ? def.intro?.(v) || def.blurb : def.banner(v),
      shoveReady: me ? 1 - me.shoveCooldown / SHOVE_COOLDOWN_TICKS : 1,
      dashReady: me ? 1 - me.dashCooldown / DASH_COOLDOWN_TICKS : 1,
      event: { kind: s.event.kind, frac: s.event.left / EVENT_DURATION_TICKS, dir: s.event.dir },
      mapName: `${LAYOUT_NAMES[LAYOUTS[s.map.layout]] ?? ''} · ${FLOOR_NAMES[FLOORS[s.map.floor]] ?? ''}`,
      power: me?.power ?? 0,
      powerFrac: me ? me.powerLeft / powerTicks(me.power) : 0,
      hint: def.hint,
      status: s.status,
      pingMs: s.rttMs > 0 ? s.rttMs : null,
      spectating: s.spectator,
    };
  }

  results(): ResultsState {
    if (this.state.phase !== 'results' && this.latched) return this.latched;
    return this.buildResults();
  }

  private buildResults(): ResultsState {
    const s = this.state;
    const parts = resultsOf(gameInfo(s.game), this.roundView(), this.log);
    if (s.cup.total > 0) for (const r of parts.rows) r.gained = Math.max(0, (s.roster.find((q) => q.id === r.id)?.pts ?? 0) - (this.ptsBefore.get(r.id) ?? 0));
    return {
      ...parts,
      canAgain: false,
      canContinue: true,
      cup:
        s.cup.total > 0
          ? {
              done: s.cup.done,
              total: s.cup.total,
              final: s.cup.done >= s.cup.total,
              next: s.cup.done >= s.cup.total ? null : GAME_IDS[(GAME_IDS.indexOf(s.game) + 1) % GAME_IDS.length],
              standings: s.roster
                .filter((r) => !r.spectator)
                .map((r) => ({ name: r.name, pts: r.pts, color: r.color, me: r.id === s.me }))
                .sort((a, b) => b.pts - a.pts),
            }
          : null,
    };
  }
}
