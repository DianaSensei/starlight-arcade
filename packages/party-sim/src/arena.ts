import { ARENA_RADIUS_TILES, ARENA_TILES, TILE_SIZE } from './constants';
import { TILE_ICE, TILE_PAD, TILE_PLAIN, type Tile } from './types';

const MID = (ARENA_TILES - 1) / 2;

/** The tiles of a fresh arena: a square grid cut to a rough circle, in row-major order. */
export function buildTiles(): Tile[] {
  const out: Tile[] = [];
  for (let j = 0; j < ARENA_TILES; j++) {
    for (let i = 0; i < ARENA_TILES; i++) {
      if (Math.hypot(i - MID, j - MID) <= ARENA_RADIUS_TILES) out.push({ i, j, state: 'solid', timer: 0, dwell: 0, kind: TILE_PLAIN, owner: -1 });
    }
  }
  return out;
}

/** The shapes an arena can start in. Every shape uses the same tile list: the missing floor is just tiles that start gone. */
export const LAYOUTS = ['classic', 'donut', 'cross', 'pitch'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const LAYOUT_NAMES: Record<Layout, string> = { classic: 'Đảo tròn', donut: 'Vành khuyên', cross: 'Chữ thập', pitch: 'Sân bóng' };
/** The ones a round may draw; the pitch belongs to the football game. */
const RANDOM_LAYOUTS = ['classic', 'donut', 'cross'] as const;

/** Whether the cell (i, j) starts as a hole in this layout. */
export function isHole(layout: Layout, i: number, j: number): boolean {
  const di = Math.abs(i - MID);
  const dj = Math.abs(j - MID);
  if (layout === 'donut') return Math.hypot(di, dj) <= 1.5;
  if (layout === 'cross') return di >= 2 && dj >= 2;
  // The field and a goal at each end of x; the caps at the ends of z are cut off.
  if (layout === 'pitch') return dj > 3 || (di > 3 && dj > 1);
  return false;
}

/** The layout a round of `game` takes for this seed: the sweeper needs its middle, so it keeps the classic island. */
export function pickLayout(game: string, seed: number): Layout {
  if (game === 'sweep') return 'classic';
  if (game === 'soccer') return 'pitch';
  return RANDOM_LAYOUTS[((seed >>> 4) >>> 0) % RANDOM_LAYOUTS.length];
}

/** What the floor is made of. Like the layout, picked from the seed. */
export const FLOORS = ['plain', 'ice', 'pads', 'mixed'] as const;
export type Floor = (typeof FLOORS)[number];
export const FLOOR_NAMES: Record<Floor, string> = { plain: 'Sàn thường', ice: 'Sàn băng', pads: 'Sàn nảy', mixed: 'Băng và nảy' };

/** Kind of the tile at (i, j): ice fills the middle patch, pads sit on the four spokes, both leave the edge plain. */
export function floorKind(floor: Floor, i: number, j: number): number {
  const di = i - MID;
  const dj = j - MID;
  const ice = Math.hypot(di, dj) <= 2.5;
  const pad = (Math.abs(di) === 3 && dj === 0) || (Math.abs(dj) === 3 && di === 0);
  if ((floor === 'ice' || floor === 'mixed') && ice) return TILE_ICE;
  if ((floor === 'pads' || floor === 'mixed') && pad) return TILE_PAD;
  return TILE_PLAIN;
}

/** The floor of a round: no pads for the sweeper (it throws bodies about enough) nor for football (they would sit in the goal mouths). */
export function pickFloor(game: string, seed: number): Floor {
  const f = FLOORS[((seed >>> 9) >>> 0) % FLOORS.length];
  if (game === 'sweep' || game === 'soccer') return f === 'pads' || f === 'mixed' ? 'plain' : f;
  return f;
}

/** Grid cell to position in the tile list (-1 where the arena has no tile). Fixed: every arena is cut the same way. */
const INDEX: number[] = (() => {
  const idx = new Array<number>(ARENA_TILES * ARENA_TILES).fill(-1);
  buildTiles().forEach((t, k) => {
    idx[t.j * ARENA_TILES + t.i] = k;
  });
  return idx;
})();

/** Number of tiles in an arena. */
export const TILE_COUNT = INDEX.filter((k) => k >= 0).length;

/** Position in the tile list of cell (i, j), or -1 when it is outside the arena. */
export function tileIndex(i: number, j: number): number {
  if (i < 0 || j < 0 || i >= ARENA_TILES || j >= ARENA_TILES) return -1;
  return INDEX[j * ARENA_TILES + i];
}

/** Position in the tile list of the tile under world point (x, z), or -1. */
export function tileIndexAt(x: number, z: number): number {
  return tileIndex(Math.floor(x / TILE_SIZE + ARENA_TILES / 2), Math.floor(z / TILE_SIZE + ARENA_TILES / 2));
}

/** World x of the middle of column i. */
export function tileCenterX(i: number): number {
  return (i - MID) * TILE_SIZE;
}

/** World z of the middle of row j. */
export function tileCenterZ(j: number): number {
  return (j - MID) * TILE_SIZE;
}
