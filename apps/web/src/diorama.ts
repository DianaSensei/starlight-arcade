import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GameId } from '@starlight/party-sim';
import { BEAN_HEX, FLOOR_HEX, TEAM_HEX, WARN_HEX } from './palette';
import { type Bean, type BeanKit, blink, poseArms } from './scene/bean';
import { createSlab, createStar, matte, tintVertices } from './scene/shapes';
import { hash } from './scene/sky';
import { createFootball } from './soccerView';

const WARN = Color3.FromHexString(WARN_HEX);

/** A little arena where beans play one game for ever: on the home screen's stage, and inside each gate of the plaza. */
export interface Diorama {
  node: TransformNode;
  /** `clock`: seconds since the scene started. */
  tick(clock: number): void;
  dispose(): void;
}

interface Tile {
  x: number;
  z: number;
  y: number;
  /** 0 hides it. */
  size: number;
  base: Color3;
  color: Color3;
  seed: number;
}

interface Parts {
  scene: Scene;
  node: TransformNode;
  /** Edge of one tile, everything is sized from it. */
  cell: number;
  half: number;
  beans: Bean[];
  colors: Color3[];
  tiles: Tile[];
}

/** Moves what belongs to one game. */
type Tick = (clock: number) => void;

export function createDiorama(scene: Scene, kit: BeanKit, game: GameId, o: { grid: number; cell: number; beans: number }): Diorama {
  const { grid, cell } = o;
  const node = new TransformNode(`diorama-${game}`, scene);
  const slab = createSlab('dioramaTile', scene, { width: cell * 0.95, depth: cell * 0.95, height: cell * 0.5, radius: cell * 0.13, bevel: cell * 0.045 });
  slab.parent = node;
  slab.material = matte(scene, 'dioramaTileMat', '#ffffff', 0);
  slab.receiveShadows = true;
  slab.alwaysSelectAsActiveMesh = true;
  const shades = FLOOR_HEX[game].map((h) => Color3.FromHexString(h));
  const tiles: Tile[] = [];
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const base = shades[game === 'soccer' ? i % 2 : (i + 2 * j) % 3];
      tiles.push({ x: (i - (grid - 1) / 2) * cell, z: (j - (grid - 1) / 2) * cell, y: 0, size: 1, base, color: base.clone(), seed: i * 17 + j * 31 + 5 });
    }
  }
  const matrices = new Float32Array(tiles.length * 16);
  const colors = new Float32Array(tiles.length * 4).fill(1);
  slab.thinInstanceSetBuffer('matrix', matrices, 16, false);
  slab.thinInstanceSetBuffer('color', colors, 4, false);

  const beanColors = Array.from({ length: o.beans }, (_, k) => Color3.FromHexString(game === 'soccer' ? TEAM_HEX[k % 2] : BEAN_HEX[(k * 3) % BEAN_HEX.length]));
  const beans = beanColors.map((c) => {
    const b = kit.make(c);
    b.root.parent = node;
    b.root.scaling.setAll(cell * 0.72);
    return b;
  });
  const half = (grid * cell) / 2;
  const parts: Parts = { scene, node, cell, half, beans, colors: beanColors, tiles };
  const props = PROPS[game](parts);

  const at = new Vector3();
  const size = new Vector3();
  const turn = Quaternion.Identity();
  const m = new Matrix();
  return {
    node,
    tick(clock) {
      beans.forEach((b, k) => {
        const speed = (k % 2 ? 1 : -1) * (0.55 + k * 0.13);
        const a = clock * speed + k * 1.9;
        const r = half * (0.28 + (k / Math.max(1, beans.length - 1)) * 0.5);
        const hop = Math.abs(Math.sin(clock * 5 + k * 3));
        b.root.position.set(Math.cos(a) * r, hop * cell * 0.24, Math.sin(a) * r);
        b.root.rotation.y = -a + (speed > 0 ? 0 : Math.PI);
        b.body.scaling.set(1 + (1 - hop) * 0.07, 1 - (1 - hop) * 0.09, 1 + (1 - hop) * 0.07);
        poseArms(b, 'run', clock * 9 + k);
        blink(b, clock, k);
      });
      props(clock);
      tiles.forEach((t, k) => {
        Matrix.ComposeToRef(size.setAll(t.size), turn, at.set(t.x, t.y, t.z), m);
        m.copyToArray(matrices, k * 16);
        colors[k * 4] = t.color.r;
        colors[k * 4 + 1] = t.color.g;
        colors[k * 4 + 2] = t.color.b;
      });
      slab.thinInstanceBufferUpdated('matrix');
      slab.thinInstanceBufferUpdated('color');
    },
    dispose() {
      for (const b of beans) b.dispose();
      node.dispose(false, true);
    },
  };
}

const PROPS: Record<GameId, (d: Parts) => Tick> = {
  /** Tiles warm up, drop away and come back, each on its own slow cycle. */
  collapse: (d) => (clock) => {
    for (const t of d.tiles) {
      const cycle = 7 + hash(t.seed) * 6;
      const p = ((clock + hash(t.seed + 1) * cycle) % cycle) / cycle;
      const falling = p >= 0.78 && p < 0.96;
      const warm = p > 0.6 && p < 0.96 ? Math.min(1, (p - 0.6) / 0.12) : 0;
      Color3.LerpToRef(t.base, WARN, warm, t.color);
      t.y = falling ? -Math.pow((p - 0.78) * 14, 2) * d.cell : 0;
      t.size = falling ? Math.max(0, 1 - (p - 0.78) * 5) : p >= 0.96 ? (p - 0.96) / 0.04 : 1;
    }
  },

  stars: (d) => {
    const gold = matte(d.scene, 'propGold', '#ffc928', 0.3);
    const stars = Array.from({ length: 6 }, (_, k) => {
      const s = createStar(`propStar${k}`, d.scene, d.cell * 0.42);
      s.material = gold;
      s.parent = d.node;
      const a = k * 2.4;
      const r = d.half * (0.35 + (k % 3) * 0.22);
      s.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      return s;
    });
    return (clock) => stars.forEach((s, k) => {
      s.position.y = d.cell * (0.62 + Math.sin(clock * 2 + k) * 0.12);
      s.rotation.y = clock * 1.6 + k;
    });
  },

  /** The tile under each bean takes its colour, and keeps it until another bean comes by. */
  paint: (d) => () => {
    d.beans.forEach((b, k) => {
      const p = b.root.position;
      const t = d.tiles.find((q) => Math.abs(q.x - p.x) < d.cell / 2 && Math.abs(q.z - p.z) < d.cell / 2);
      if (t) Color3.LerpToRef(d.colors[k], t.base, 0.2, t.color);
    });
  },

  sweep: (d) => {
    const bar = striped(d.scene, d.half * 1.9, d.cell * 0.32);
    bar.parent = d.node;
    bar.position.y = d.cell * 0.34;
    return (clock) => void (bar.rotation.y = clock * 1.3);
  },

  /** A goal at each end, and a football that goes from bean to bean. */
  soccer: (d) => {
    for (const side of [-1, 1]) {
      const frame = matte(d.scene, `propGoal${side}`, TEAM_HEX[side < 0 ? 0 : 1], 0.15);
      const bar = (depth: number, height: number, z: number, y: number) => {
        const m = CreateBox('propBar', { width: d.cell * 0.13, height, depth }, d.scene);
        m.parent = d.node;
        m.position.set(side * (d.half - d.cell * 0.4), y, z);
        m.material = frame;
      };
      for (const z of [-1, 1]) bar(d.cell * 0.13, d.cell * 1.3, z * d.cell * 1.1, d.cell * 0.65);
      bar(d.cell * 2.33, d.cell * 0.13, 0, d.cell * 1.3);
    }
    const ball = createFootball(d.scene, d.cell * 0.3);
    ball.parent = d.node;
    const HOLD = 1.1;
    return (clock) => {
      const [from, to, t] = handover(d, clock, HOLD);
      // Eased: kicked hard, slowing down on its way to the next bean.
      const f = 1 - (1 - t) * (1 - t);
      ball.position.set(from.x + (to.x - from.x) * f, d.cell * 0.3, from.z + (to.z - from.z) * f);
      ball.rotation.set(clock * 5, clock * 1.3, 0);
    };
  },

  /** A blinking bomb that hops from bean to bean. */
  bomb: (d) => {
    const node = new TransformNode('propBomb', d.scene);
    node.parent = d.node;
    const shell = matte(d.scene, 'propShell', '#2b2a3d');
    const ball = CreateSphere('propBall', { diameter: d.cell * 0.56, segments: 14 }, d.scene);
    ball.material = shell;
    const cap = CreateCylinder('propCap', { height: d.cell * 0.12, diameter: d.cell * 0.2, tessellation: 10 }, d.scene);
    cap.position.y = d.cell * 0.3;
    cap.material = matte(d.scene, 'propCapM', '#d2a14d', 0.2);
    const spark = CreateSphere('propSpark', { diameter: d.cell * 0.15, segments: 6 }, d.scene);
    spark.position.y = d.cell * 0.42;
    spark.material = matte(d.scene, 'propSparkM', '#ffca3a', 1);
    for (const m of [ball, cap, spark]) m.parent = node;
    return (clock) => {
      const [from, to, t] = handover(d, clock, 2.4);
      // Held most of the time, then a quick arc to the next bean.
      const f = Math.max(0, (t - 0.86) / 0.14);
      node.position.set(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f + d.cell * (1.32 + Math.sin(f * Math.PI) * 0.6), from.z + (to.z - from.z) * f);
      const hot = 0.5 + 0.5 * Math.sin(clock * (6 + t * 16));
      shell.emissiveColor.set(0.85 * hot, 0.12 * hot, 0.06 * hot);
      node.scaling.setAll(1 + hot * 0.12);
    };
  },
};

/** Something goes from bean to bean, `hold` seconds each: who has it, who is next, and how far along (0..1). */
function handover(d: Parts, clock: number, hold: number): [Vector3, Vector3, number] {
  const n = Math.floor(clock / hold);
  return [d.beans[n % d.beans.length].root.position, d.beans[(n + 1) % d.beans.length].root.position, clock / hold - n];
}

/** A roller in red and white stripes, lying along z. */
export function striped(scene: Scene, length: number, thick: number, stripes = 7): Mesh {
  const parts = Array.from({ length: stripes }, (_, n) => {
    const m = CreateCylinder(`stripe${n}`, { height: length / stripes, diameter: thick, tessellation: 18 }, scene);
    m.rotation.x = Math.PI / 2;
    m.position.z = -length / 2 + (length / stripes) * (n + 0.5);
    return tintVertices(m, n % 2 ? '#ffffff' : '#ff5f4a');
  });
  const m = Mesh.MergeMeshes(parts, true)!;
  m.name = 'roller';
  m.material = matte(scene, 'rollerMat', '#ffffff', 0.08);
  m.isPickable = false;
  return m;
}
