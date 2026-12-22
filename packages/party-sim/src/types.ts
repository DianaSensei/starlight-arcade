/** What a player wants this tick. Values from outside are untrusted: `sanitizeInput` makes them safe. */
export interface Input {
  /** Wanted move along x, -1..1. */
  mx: number;
  /** Wanted move along z, -1..1. */
  mz: number;
  shove: boolean;
  /** A burst of speed the way you aim (has its own cooldown). */
  dash: boolean;
}

export const NO_INPUT: Readonly<Input> = { mx: 0, mz: 0, shove: false, dash: false };

/** A power a body can hold for a while. 0 is none. */
export const POWER_NONE = 0;
export const POWER_SPEED = 1;
export const POWER_SHIELD = 2;
export const POWER_MIGHTY = 3;
export const POWER_COUNT = 3;

/** A happening that changes the rules for a while in the middle of a round. 0 is none. */
export const EVENT_NONE = 0;
/** A steady wind pushes everyone one way. */
export const EVENT_WIND = 1;
/** Every star is worth double (the star game). */
export const EVENT_GOLD = 2;
/** The floor shakes loose much faster (collapse and sweep). */
export const EVENT_QUAKE = 3;
/** Everyone paints the tiles next to theirs too (the paint game). */
export const EVENT_BRUSH = 4;

export interface ActiveEvent {
  kind: number;
  /** Ticks until it ends. */
  left: number;
  /** Wind direction, 0..7 in steps of 45° (see WIND_DIRS); 0 for the other kinds. */
  dir: number;
}

/** A power-up lying on the floor. */
export interface Item {
  kind: number;
  x: number;
  z: number;
}

/** The games a room can play. All share the arena, the beans and the shove. */
export type GameId = 'collapse' | 'stars' | 'bomb' | 'sweep' | 'paint' | 'soccer';
/** In the order a cup plays them and the hub shows them: two games of the same kind never follow each other. */
export const GAME_IDS: readonly GameId[] = ['collapse', 'stars', 'bomb', 'soccer', 'sweep', 'paint'];

export interface Body {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Direction the body faces, rad, 0 = +z, grows toward +x. */
  facing: number;
  alive: boolean;
  /** Standing on a floor tile (not falling). */
  grounded: boolean;
  /** Ticks until the next shove is allowed. */
  shoveCooldown: number;
  /** Ticks until the next dash is allowed. */
  dashCooldown: number;
  /** Tick it went out, or -1 while alive. */
  outTick: number;
  /** Stars held (the star game), tiles owned (the paint game), goals scored (the football game); 0 elsewhere. */
  score: number;
  /** The power held (POWER_*), and ticks left on it. */
  power: number;
  powerLeft: number;
  /** Holding the bomb (the bomb game). It makes the body faster, so a client predicting its own body needs it. */
  carry: boolean;
  /** 0 or 1 in a team game, else -1. Team 0 starts on the -x side and shoots toward +x. */
  team: number;
}

/** The ball of the football game. It rolls on the floor, so it has no height. */
export interface Ball {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/** The football match: the ball and the score. */
export interface Match {
  ball: Ball;
  /** Goals of team 0 and team 1. */
  goals: [number, number];
  /** Ticks until the next kick-off, while a goal is being celebrated. */
  wait: number;
  /** Who touched the ball last, by place in `Round.bodies` (-1 nobody since the kick-off). */
  last: number;
  /** The same for each team: a goal is credited to the last of the scoring side, even when a defender got a foot to it. */
  touch: [number, number];
  /** Ticks the ball has been lying still at the boards. */
  still: number;
}

/** The bomb of the bomb game. Who holds it is `Body.carry`. */
export interface Bomb {
  /** Ticks until it goes off; 0 while there is none. */
  fuse: number;
  /** Ticks until the holder may pass it on. */
  lock: number;
  /** Ticks until the next one is handed out, while there is none. */
  wait: number;
  /** How many have been handed out. */
  count: number;
}

/** A star lying on the floor. */
export interface Star {
  x: number;
  z: number;
}

export type TileState = 'solid' | 'shaking' | 'gone';

/** What a tile is made of: 0 plain, 1 ice (slippery), 2 pad (springs a moving body on). */
export const TILE_PLAIN = 0;
export const TILE_ICE = 1;
export const TILE_PAD = 2;

export interface Tile {
  /** TILE_* kind. Fixed for the whole round. */
  kind: number;
  /** Grid column, 0..ARENA_TILES-1 (x grows with it). */
  i: number;
  /** Grid row, 0..ARENA_TILES-1 (z grows with it). */
  j: number;
  state: TileState;
  /** Ticks left before a shaking tile falls. */
  timer: number;
  /** Ticks someone has been standing on a solid tile (wears off while empty). */
  dwell: number;
  /** Whose colour it has (the paint game): the place of a body in `Round.bodies`, or -1 for nobody. */
  owner: number;
}

export type Phase = 'running' | 'over';

export interface Placement {
  id: string;
  /** 1 = winner. Bodies that went out on the same tick share a place. */
  place: number;
}

export interface Round {
  game: GameId;
  seed: number;
  /** Random generator state (see rng.ts). */
  rngState: number;
  /** Ticks simulated so far. */
  tick: number;
  phase: Phase;
  /** Bodies in a fixed order: the order players were given at the start. */
  bodies: Body[];
  tiles: Tile[];
  /** Stars on the floor (the star game). */
  stars: Star[];
  /** Power-ups on the floor. */
  items: Item[];
  /** Filled when the round is over. */
  placements: Placement[];
  /** How many bodies the round started with. */
  startCount: number;
  /** What is happening now (kind EVENT_NONE between events), and the tick the next one starts. */
  event: ActiveEvent;
  nextEventTick: number;
  /** The map this round is played on (see arena.ts). */
  layout: string;
  floor: string;
  /** The bomb game's bomb (all zero elsewhere). */
  bomb: Bomb;
  /** The football match, or null in every other game. */
  match: Match | null;
}

export type RoundEvent =
  | { t: 'shove'; id: string; hit: string[] }
  | { t: 'tileShake'; i: number; j: number }
  | { t: 'tileFall'; i: number; j: number }
  | { t: 'out'; id: string }
  | { t: 'star'; id: string; x: number; z: number }
  | { t: 'respawn'; id: string }
  | { t: 'pickup'; id: string; kind: number }
  | { t: 'powerEnd'; id: string }
  | { t: 'dash'; id: string }
  | { t: 'eventStart'; kind: number; dir: number }
  | { t: 'eventEnd'; kind: number }
  | { t: 'bombNew'; id: string }
  | { t: 'bombPass'; from: string; id: string }
  | { t: 'boom'; id: string; x: number; z: number }
  | { t: 'kick'; id: string }
  /** `id`: who gets the goal, '' when nobody of that team had touched the ball (an own goal). */
  | { t: 'goal'; team: number; id: string }
  | { t: 'kickoff' }
  | { t: 'end' };
