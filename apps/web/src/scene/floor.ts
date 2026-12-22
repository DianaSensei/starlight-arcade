import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { GRAVITY, TILE_DWELL_TICKS, TILE_ICE, TILE_PAD, TILE_SHAKE_TICKS, TILE_SIZE, tileCenterX, tileCenterZ } from '@starlight/party-sim';
import { BEAN_HEX, FLOOR_HEX, ICE_HEX, PAD_HEX, WARN_HEX } from '../palette';
import type { Playable } from '../playable';
import { createSlab, matte, tintVertices } from './shapes';

const GAP = 0.07;
const THICK = 0.62;
const WARN = Color3.FromHexString(WARN_HEX);
const ICE = ICE_HEX.map((h) => Color3.FromHexString(h));
const BEANS = BEAN_HEX.map((h) => Color3.FromHexString(h));
const MAX_TILES = 128;

interface TileView {
  base: Color3;
  kind: number;
  /** Falling after the tile is gone: cosmetic only. */
  y: number;
  v: number;
  tilt: number;
  falling: boolean;
  /** Not there from the start of the round (the layout). */
  hole: boolean;
  /** Whose colour it shows (the paint game), and 1 right after it changed, fading out. */
  owner: number;
  pop: number;
}

export interface FloorView {
  build(game: Playable): void;
  /** `onBreak`: a tile gave way just now, at (x, z). */
  update(game: Playable, now: number, dt: number, onBreak: (x: number, z: number, color: Color3) => void): void;
}

/** The floor in one draw call for all tiles, one for the spring pads and one for the shine of the ice. */
export function createFloor(scene: Scene): FloorView {
  const slab = createSlab('floor', scene, { width: TILE_SIZE - GAP, depth: TILE_SIZE - GAP, height: THICK, radius: 0.24, bevel: 0.08 });
  slab.material = matte(scene, 'floorMat', '#ffffff', 0);
  slab.receiveShadows = true;
  // A spring pad: a button with a white rim.
  const button = CreateCylinder('padTop', { diameterTop: 1.06, diameterBottom: 1.2, height: 0.12, tessellation: 28 }, scene);
  const rim = CreateTorus('padRim', { diameter: 1.28, thickness: 0.11, tessellation: 28 }, scene);
  button.position.y = 0.06;
  rim.position.y = 0.03;
  const pad = Mesh.MergeMeshes([tintVertices(button, PAD_HEX), tintVertices(rim, '#ffffff')], true)!;
  pad.material = matte(scene, 'padMat', '#ffffff', 0.12);
  pad.receiveShadows = true;
  // Two slanted streaks: this tile is slippery.
  const streaks = [[-0.2, 0.95], [0.22, 0.5]].map(([x, len], k) => {
    const m = createSlab(`glint${k}`, scene, { width: 0.13, depth: len, height: 0.02, radius: 0.06, bevel: 0.005 });
    m.position.set(x, 0.012, k * 0.14);
    m.rotation.y = 0.62;
    return m;
  });
  const glint = Mesh.MergeMeshes(streaks, true)!;
  glint.material = matte(scene, 'glintMat', '#ffffff', 0.5);

  const layer = (mesh: Mesh) => {
    const matrices = new Float32Array(MAX_TILES * 16);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    mesh.thinInstanceCount = 0;
    return { mesh, matrices, n: 0 };
  };
  const tiles = layer(slab);
  const pads = layer(pad);
  const glints = layer(glint);
  const colors = new Float32Array(MAX_TILES * 4).fill(1);
  slab.thinInstanceSetBuffer('color', colors, 4, false);

  let views: TileView[] = [];
  const pos = new Vector3();
  const one = Vector3.One();
  const turn = new Quaternion();
  const m = new Matrix();
  const c = new Color3();
  const baseOf = (game: Playable, i: number, j: number, kind: number): Color3 => {
    const n = (i + 2 * j) % 3;
    if (kind === TILE_ICE) return ICE[n];
    return Color3.FromHexString(FLOOR_HEX[game.game][game.game === 'soccer' ? i % 2 : n]);
  };

  return {
    build(game) {
      views = game.tiles.map((t) => {
        const hole = t.state === 'gone';
        return { base: baseOf(game, t.i, t.j, t.kind), kind: t.kind, y: hole ? -99 : 0, v: 0, tilt: 0, falling: hole, hole, owner: -1, pop: 0 };
      });
    },
    update(game, now, dt, onBreak) {
      tiles.n = pads.n = glints.n = 0;
      game.tiles.forEach((t, k) => {
        const v = views[k];
        if (!v) return;
        const x = tileCenterX(t.i);
        const z = tileCenterZ(t.j);
        // What the tile is made of arrives with the snapshots, so look again whenever it differs.
        if (v.kind !== t.kind) {
          v.kind = t.kind;
          v.base = baseOf(game, t.i, t.j, t.kind);
        }
        let dx = 0;
        let dz = 0;
        let y = 0;
        if (t.state === 'solid') {
          v.falling = false;
          // Lingering warms the tile a little, before it starts to shake.
          Color3.LerpToRef(v.base, WARN, Math.min(1, t.dwell / TILE_DWELL_TICKS) * 0.4, c);
          if (t.owner !== v.owner) {
            v.owner = t.owner;
            v.pop = 1;
          }
          // Paint: the bean's colour, a shade off so the bean stands out on its own floor, bright for a moment when fresh.
          const painter = t.owner >= 0 ? game.bodies[t.owner] : undefined;
          if (painter) {
            Color3.LerpToRef(BEANS[painter.color % BEANS.length], v.base, 0.26, c);
            c.scaleToRef(0.9 + 0.2 * v.pop, c);
          }
          v.pop = Math.max(0, v.pop - dt / 0.3);
          y = Math.sin(v.pop * Math.PI) * 0.16;
        } else if (t.state === 'shaking') {
          const p = 1 - t.timer / TILE_SHAKE_TICKS;
          const amp = 0.015 + 0.07 * p;
          Color3.LerpToRef(v.base, WARN, Math.min(1, 0.35 + p), c);
          dx = Math.sin(now * 70 + k) * amp;
          dz = Math.cos(now * 61 + k * 2) * amp;
          y = -p * 0.06;
        } else {
          if (v.hole) return;
          c.copyFrom(WARN);
          if (!v.falling) {
            v.falling = true;
            v.y = v.v = v.tilt = 0;
            onBreak(x, z, v.base);
          }
          v.v -= GRAVITY * dt;
          v.y += v.v * dt;
          v.tilt += dt;
          if (v.y < -25) return;
          y = v.y;
        }
        const tilt = t.state === 'gone' ? v.tilt : 0;
        Quaternion.RotationYawPitchRollToRef(0, tilt * 1.6, tilt * 1.1, turn);
        Matrix.ComposeToRef(one, turn, pos.set(x + dx, y, z + dz), m);
        m.copyToArray(tiles.matrices, tiles.n * 16);
        colors[tiles.n * 4] = c.r;
        colors[tiles.n * 4 + 1] = c.g;
        colors[tiles.n * 4 + 2] = c.b;
        tiles.n++;
        const top = v.kind === TILE_PAD ? pads : v.kind === TILE_ICE && v.owner < 0 ? glints : null;
        if (top) m.copyToArray(top.matrices, top.n++ * 16);
      });
      for (const l of [tiles, pads, glints]) {
        l.mesh.setEnabled(l.n > 0);
        l.mesh.thinInstanceCount = l.n;
        if (l.n > 0) l.mesh.thinInstanceBufferUpdated('matrix');
      }
      slab.thinInstanceBufferUpdated('color');
    },
  };
}
