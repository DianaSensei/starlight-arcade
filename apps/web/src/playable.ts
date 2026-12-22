import type { Ball, GameId, Input, Item, RoundEvent, Star, Tile } from '@starlight/party-sim';
import type { BoardRow, ResultRow, Standing, TopView } from './games';
import type { AwardId, FeedKind } from './roundLog';

/** A body ready to draw: positions already blended for this frame. */
export interface DrawBody {
  id: string;
  x: number;
  y: number;
  z: number;
  facing: number;
  vx: number;
  vz: number;
  alive: boolean;
  grounded: boolean;
  /** Ticks until the next shove. */
  shoveCooldown: number;
  /** The body of the player at this keyboard. */
  mine: boolean;
  name: string;
  /** Bean colour, 0..7. */
  color: number;
  /** Stars held (the star game). */
  score: number;
  /** The power held (POWER_* in party-sim, 0 none) and ticks left on it. */
  power: number;
  powerLeft: number;
  /** Ticks until the next dash. */
  dashCooldown: number;
  /** Holding the bomb. */
  carry: boolean;
  /** 0 or 1 in a team game, else -1. */
  team: number;
}

/** What is happening in the round now: kind (EVENT_* in party-sim, 0 none), ticks left, wind direction 0..7. */
export interface LiveEvent {
  kind: number;
  left: number;
  dir: number;
}

/** Which screen to show. The 3D arena is always behind it. */
export type Screen = 'hub' | 'countdown' | 'playing' | 'results';

export type LinkStatus = 'online' | 'connecting' | 'reconnecting' | 'closed';

export interface PlayerRow {
  id: string;
  name: string;
  ready: boolean;
  host: boolean;
  /** Watching until the next round. */
  spectator: boolean;
  /** Disconnected or tab hidden: the room is waiting for them. */
  away: boolean;
  mine: boolean;
  bot: boolean;
  /** Position among those playing, for the colour of their bean. */
  colorIndex: number;
  /** Points in the cup going on (0 outside one). */
  pts: number;
  /** Their record in this room: rounds won, rounds played, wins in a row. */
  wins: number;
  rounds: number;
  streak: number;
  /** Their round trip, or null when there is none (a computer player, or not measured yet). */
  pingMs: number | null;
}

/** The hub (lobby) screen. */
export interface HubState {
  mode: 'online' | 'local';
  roomCode: string | null;
  inviteLink: string | null;
  status: LinkStatus;
  pingMs: number | null;
  players: PlayerRow[];
  maxPlayers: number;
  selected: GameId;
  /** This player may choose the game (the host online, anyone locally). */
  canPick: boolean;
  meReady: boolean;
  /** This player may press the ready (or start) button. */
  canReady: boolean;
  readyCount: number;
  needCount: number;
  /** The text of the main button. */
  readyLabel: string;
  /** The cup: rounds played, rounds in all (0 = none), and whether this player may set it. */
  cup: { done: number; total: number; canSet: boolean };
}

/** Somebody named on screen: their portrait colour, and team (-1 none). */
export interface Who {
  name: string;
  color: number;
  team: number;
  mine: boolean;
}

/** A line of news: who did it, to whom, and a word more. */
export interface FeedLine {
  key: number;
  kind: FeedKind;
  a: Who | null;
  b: Who | null;
  note: string;
}

/** The in-game screen: top bar, scoreboard, hints. */
export interface HudState {
  game: GameId;
  phase: 'countdown' | 'playing';
  /** Seconds left in the countdown. */
  countdown: number;
  top: TopView;
  board: BoardRow[];
  standing: Standing | null;
  feed: FeedLine[];
  /** "Vòng 2/3" in a cup, else ''. */
  round: string;
  /** A line over the screen for this player, or ''. */
  banner: string;
  /** 0..1, how recharged the shove is, and the dash. */
  shoveReady: number;
  dashReady: number;
  /** The mid-round event going on (kind 0: none) and how much of it is left, 0..1. */
  event: { kind: number; frac: number; dir: number };
  /** The map of this round, e.g. 'Vành khuyên · Sàn băng' ('' when none). */
  mapName: string;
  /** The power this player holds (0 none) and how much of it is left, 0..1. */
  power: number;
  powerFrac: number;
  hint: string;
  status: LinkStatus;
  pingMs: number | null;
  /** This player has no body in the round. */
  spectating: boolean;
}

/** The results screen. */
export interface ResultsState {
  game: GameId;
  title: string;
  subtitle: string;
  /** This player (or their team) won. */
  won: boolean;
  rows: ResultRow[];
  awards: { id: AwardId; title: string; note: string; who: Who }[];
  /** The falls this player caused and suffered, or null when the round was not seen whole. */
  mine: { kos: number; falls: number } | null;
  /** Seconds the round took, when known. */
  seconds: number | null;
  /** Local game: play the same game again. */
  canAgain: boolean;
  /** Online: the results stay until this player moves on (the button goes to the hub). */
  canContinue: boolean;
  /** Online cup standings, best first; null outside a cup. `final` once its last round is in, else `next` is the game that follows. */
  cup: { done: number; total: number; final: boolean; next: GameId | null; standings: { name: string; pts: number; color: number; me: boolean }[] } | null;
}

/** What `main` drives, and the 3D view and the screens read: a game on this machine or one on a server. */
export interface Playable {
  /** Grows when the set of things to draw is rebuilt (a new round). */
  readonly generation: number;
  readonly game: GameId;
  readonly stars: readonly Star[];
  /** Power-ups on the floor. */
  readonly items: readonly Item[];
  /** The mid-round event going on. */
  readonly event: LiveEvent;
  /** Ticks until the bomb goes off (0: there is none). */
  readonly bombLeft: number;
  /** The football, blended for this frame, or null in every other game. */
  readonly ball: Ball | null;
  /** Round tick for drawing the sweeper bars (fractional). */
  readonly roundTick: number;
  readonly screen: Screen;
  readonly tiles: readonly Tile[];
  readonly bodies: readonly DrawBody[];
  /** Advances by a frame. `read` gives the local player's keys for each tick that runs. */
  update(frameSec: number, read: () => Input): void;
  takeEvents(): RoundEvent[];
  hub(): HubState;
  hud(): HudState;
  results(): ResultsState;
  /** Short messages for toasts since the last call (someone joined, the game changed...). */
  takeNotices(): string[];
  /** Choose the game (the host online, anyone locally). Only in the hub. */
  pick(game: GameId): void;
  /** Online: the host sets a cup of this many rounds (0 none). */
  setCup(rounds: number): void;
  /** The main button: ready / not ready online, start locally. */
  ready(): void;
  /** Local results: play the same game again. */
  again(): void;
  /** Local results: back to the hub. */
  toHub(): void;
  /** Leave the room (or the local game) for the first screen. */
  leave(): void;
}
