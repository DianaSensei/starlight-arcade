import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { BEAN_HEX } from '../palette';
import { createSlab, matte, tintVertices } from './shapes';
import { hash } from './sky';

const CELL = 2;
const STONE = ['#f4e6c8', '#efdfbd', '#f8ecd4'];
const LAWN = ['#8fd880', '#82cc74', '#9ce08c'];
const PATH = ['#ffd98a', '#ffd07a', '#ffe09c'];

export interface Island {
  update(clock: number): void;
}

/**
 * The floating island of the home screen: a stone square with a lawn around it, paths of warm tiles to `gates`, trees,
 * flowers, lamp posts with bunting, a fountain at `fountain`, and two balloons drifting by.
 */
export function createIsland(scene: Scene, shadows: ShadowGenerator, o: { radius: number; gates: readonly Vector3[]; fountain: Vector3 }): Island {
  const { radius, gates, fountain } = o;
  const paint = matte(scene, 'islandPaint', '#ffffff', 0.05);

  // The ground: one tile, drawn many times.
  const slab = createSlab('ground', scene, { width: CELL * 0.965, depth: CELL * 0.965, height: 1.2, radius: 0.26, bevel: 0.08 });
  slab.material = matte(scene, 'groundMat', '#ffffff', 0);
  slab.receiveShadows = true;
  slab.alwaysSelectAsActiveMesh = true;
  const spots: number[] = [];
  const tints: number[] = [];
  const m = new Matrix();
  const n = Math.ceil(radius / CELL);
  const lawn: Vector3[] = [];
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const x = i * CELL;
      const z = j * CELL;
      const d = Math.hypot(x, z);
      if (d > radius) continue;
      const seed = i * 31 + j * 57 + 9;
      const onPath = gates.some((g) => nearSegment(x, z, fountain.x, fountain.z, g.x, g.z) < CELL * 0.62);
      const grass = d > radius - 4.6 || (Math.hypot(x, z - fountain.z) > 9.4 && !onPath);
      if (grass && !onPath) lawn.push(new Vector3(x, 0, z));
      const y = d > radius - 3 ? -hash(seed) * 0.35 : 0;
      Matrix.TranslationToRef(x, y, z, m);
      spots.push(...m.asArray());
      const c = Color3.FromHexString((onPath ? PATH : grass ? LAWN : STONE)[(((i + 2 * j) % 3) + 3) % 3]);
      tints.push(c.r, c.g, c.b, 1);
    }
  }
  slab.thinInstanceSetBuffer('matrix', new Float32Array(spots), 16, true);
  slab.thinInstanceSetBuffer('color', new Float32Array(tints), 4, true);

  // What it stands on: earth, narrowing down.
  const earth = [[radius * 1.98, radius * 1.5, 3, -2.6, '#d8a873'], [radius * 1.46, radius * 0.9, 4, -6, '#c48f5e'], [radius * 0.86, 3, 6, -10.8, '#ab774b']] as const;
  const under = Mesh.MergeMeshes(earth.map(([top, bottom, height, y, c], k) => {
    const e = CreateCylinder(`earth${k}`, { diameterTop: top, diameterBottom: bottom, height, tessellation: 22 }, scene);
    e.position.y = y;
    e.convertToFlatShadedMesh();
    return tintVertices(e, c);
  }), true)!;
  under.material = paint;

  const scatter = (mesh: Mesh, at: readonly { p: Vector3; s: number; turn?: number }[], cast: boolean) => {
    mesh.material = paint;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    const data = new Float32Array(at.length * 16);
    at.forEach((q, k) => Matrix.Compose(new Vector3(q.s, q.s, q.s), Quaternion.RotationYawPitchRoll(q.turn ?? 0, 0, 0), q.p).copyToArray(data, k * 16));
    mesh.thinInstanceSetBuffer('matrix', data, 16, true);
    if (cast) shadows.addShadowCaster(mesh);
  };
  const ball = (d: number, x: number, y: number, z: number, c: string, seg = 9) => {
    const b = CreateSphere('b', { diameter: d, segments: seg }, scene);
    b.position.set(x, y, z);
    return tintVertices(b, c);
  };
  const post = (h: number, d: number, y: number, c: string) => {
    const b = CreateCylinder('p', { height: h, diameterTop: d * 0.8, diameterBottom: d, tessellation: 9 }, scene);
    b.position.y = y;
    return tintVertices(b, c);
  };

  const tree = Mesh.MergeMeshes([post(2.4, 0.7, 1.2, '#a8744a'), ball(3.1, 0, 3.6, 0, '#5fbf62'), ball(2.2, 1.05, 3.1, 0.4, '#54b259'), ball(2.1, -1, 3.2, -0.3, '#6ccb6b'), ball(1.9, 0.1, 4.8, 0.1, '#79d676')], true)!;
  tree.name = 'trees';
  scatter(tree, [[-15, 2], [15, 2], [-14, 8.5], [14, 8.5], [-15.5, -5], [15.5, -5], [0, 16.2], [-11.8, -11], [11.8, -11]].map(([x, z], k) => ({ p: new Vector3(x, 0, z), s: 0.82 + hash(k + 4) * 0.35, turn: hash(k) * 6 })), true);

  // Flowers on the lawn, each patch its own colour.
  const free = lawn.filter((p) => gates.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > 4.4));
  for (const [c, hex] of [BEAN_HEX[2], BEAN_HEX[7], '#ffffff'].entries()) {
    const flower = Mesh.MergeMeshes([post(0.4, 0.08, 0.2, '#4fae55'), ...[0, 1, 2, 3, 4].map((k) => ball(0.2, Math.cos(k * 1.257) * 0.15, 0.42, Math.sin(k * 1.257) * 0.15, hex, 5)), ball(0.17, 0, 0.46, 0, '#ffb300', 5)], true)!;
    flower.name = `flowers${c}`;
    scatter(flower, Array.from({ length: 16 }, (_, k) => {
      const p = free[Math.floor(hash(k * 7 + c * 113) * free.length)] ?? Vector3.Zero();
      return { p: new Vector3(p.x + hash(k + c) * 1.4 - 0.7, -0.02, p.z + hash(k * 3 + c) * 1.4 - 0.7), s: 0.9 + hash(k + 31) * 0.6 };
    }), false);
  }

  // Lamp posts along the edge, with flags from one to the next. None in front, where the camera looks in.
  const N = 14;
  const edge = Array.from({ length: N }, (_, k) => {
    const a = (k / N) * Math.PI * 2;
    return new Vector3(Math.cos(a) * (radius - 1.4), 0, Math.sin(a) * (radius - 1.4));
  });
  const lamp = Mesh.MergeMeshes([post(3.6, 0.26, 1.8, '#fffaf0'), ball(0.85, 0, 3.85, 0, '#fff0b8')], true)!;
  lamp.name = 'lamps';
  scatter(lamp, edge.filter((p) => p.z > -radius * 0.8).map((p) => ({ p, s: 1 })), true);
  const flags: { pos: number[]; idx: number[]; col: number[] } = { pos: [], idx: [], col: [] };
  edge.forEach((a, k) => {
    const b = edge[(k + 1) % N];
    if (a.z <= -radius * 0.8 || b.z <= -radius * 0.8) return;
    const F = 7;
    const along = (t: number): [number, number, number] => [a.x + (b.x - a.x) * t, 3.4 - Math.sin(t * Math.PI) * 0.85, a.z + (b.z - a.z) * t];
    for (let f = 0; f < F; f++) {
      const p = along((f + 0.12) / F);
      const q = along((f + 0.88) / F);
      const at = flags.pos.length / 3;
      flags.pos.push(...p, ...q, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.75, (p[2] + q[2]) / 2);
      flags.idx.push(at, at + 1, at + 2);
      const c = Color3.FromHexString(BEAN_HEX[(f + k * 3) % BEAN_HEX.length]);
      for (let v = 0; v < 3; v++) flags.col.push(c.r, c.g, c.b, 1);
    }
  });
  const bunting = new Mesh('bunting', scene);
  const vd = new VertexData();
  vd.positions = flags.pos;
  vd.indices = flags.idx;
  vd.colors = flags.col;
  vd.normals = flags.pos.map((_, k) => (k % 3 === 1 ? 1 : 0));
  vd.applyToMesh(bunting);
  const cloth = matte(scene, 'cloth', '#ffffff', 0.12);
  cloth.backFaceCulling = false;
  bunting.material = cloth;
  bunting.isPickable = false;

  // The fountain.
  const bowl = (d1: number, d2: number, h: number, y: number, c: string) => {
    const b = CreateCylinder('w', { diameterTop: d1, diameterBottom: d2, height: h, tessellation: 28 }, scene);
    b.position.y = y;
    return tintVertices(b, c);
  };
  const stone = Mesh.MergeMeshes([bowl(4.2, 4, 0.7, 0.35, '#fffaf0'), bowl(3.6, 3.6, 0.05, 0.7, '#56c3f2'), bowl(0.7, 0.9, 1.5, 1, '#fffaf0'), bowl(1.9, 0.8, 0.45, 1.75, '#fffaf0'), bowl(1.55, 1.55, 0.05, 1.97, '#7ed6fa')], true)!;
  stone.position.copyFrom(fountain);
  stone.material = paint;
  stone.receiveShadows = true;
  shadows.addShadowCaster(stone);
  const drops = CreateSphere('drops', { diameter: 0.2, segments: 5 }, scene);
  drops.material = matte(scene, 'dropMat', '#c5efff', 0.4);
  drops.isPickable = false;
  drops.alwaysSelectAsActiveMesh = true;
  const DROPS = 26;
  const dropAt = new Float32Array(DROPS * 16);
  drops.thinInstanceSetBuffer('matrix', dropAt, 16, false);

  // Two balloons, far off.
  const balloons = [0, 1].map((k) => {
    const envelope = CreateSphere('e', { diameter: 5, segments: 14 }, scene);
    envelope.scaling.y = 1.16;
    const pos = envelope.getVerticesData('position')!;
    const col = new Float32Array((pos.length / 3) * 4);
    const pair = [Color3.FromHexString(BEAN_HEX[k ? 1 : 0]), Color3.FromHexString('#fffaf0')];
    for (let v = 0; v < pos.length / 3; v++) {
      const c = pair[Math.floor(((Math.atan2(pos[v * 3 + 2], pos[v * 3]) + Math.PI) / (Math.PI * 2)) * 12) % 2];
      col.set([c.r, c.g, c.b, 1], v * 4);
    }
    envelope.setVerticesData('color', col);
    const neck = bowl(1.9, 0.9, 0.9, -3, '#ffc42e');
    const basket = bowl(1, 0.8, 0.8, -4.4, '#b57f4c');
    const b = Mesh.MergeMeshes([envelope, neck, basket], true)!;
    b.name = `balloon${k}`;
    b.material = paint;
    b.isPickable = false;
    return b;
  });

  const at = new Vector3();
  const size = new Vector3();
  const still = Quaternion.Identity();
  return {
    update(clock) {
      for (let k = 0; k < DROPS; k++) {
        const t = (clock * 0.95 + k / DROPS) % 1;
        const a = k * 2.4;
        const r = 0.25 + t * 1.25;
        Matrix.ComposeToRef(size.setAll(1 - t * 0.35), still, at.set(fountain.x + Math.cos(a) * r, 2 + 2.6 * t - 3.9 * t * t, fountain.z + Math.sin(a) * r), m);
        m.copyToArray(dropAt, k * 16);
      }
      drops.thinInstanceBufferUpdated('matrix');
      balloons.forEach((b, k) => {
        b.position.set((k ? 34 : -30) + Math.sin(clock * 0.05 + k * 2) * 7, 5 + k * 4 + Math.sin(clock * 0.5 + k) * 0.7, 34 + k * 9);
        b.rotation.y = clock * 0.12;
      });
    },
  };
}

/** How far (x, z) is from the line between two points. */
function nearSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
