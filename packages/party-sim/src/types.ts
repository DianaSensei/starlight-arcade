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
export type GameId = 'collapse' | 'stars' | 'sweep';
export const GAME_IDS: readonly GameId[] = ['collapse', 'stars', 'sweep'];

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
  /** Stars held (the star game); 0 elsewhere. */
  score: number;
  /** The power held (POWER_*), and ticks left on it. */
  power: number;
  powerLeft: number;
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
  | { t: 'end' };
