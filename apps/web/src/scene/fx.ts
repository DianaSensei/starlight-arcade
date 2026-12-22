import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { createSlab, createStar, matte } from './shapes';

/** puff: a ball of dust; bit: a crumb or a piece of paper; spark: a small star. */
export type BitKind = 'puff' | 'bit' | 'spark';

export interface Burst {
  kind: BitKind;
  x: number;
  y: number;
  z: number;
  count: number;
  /** One of these per piece. */
  colors: readonly Color3[];
  /** Sideways and upward speed, m/s; each piece gets 50 to 100% of it. */
  speed: number;
  up: number;
  /** Size at the start, m. They shrink to nothing instead of fading: solid things look better in this world. */
  size: number;
  /** Seconds. */
  life: number;
  /** m/s², downward. */
  gravity?: number;
  /** Only within this half-angle (rad) around `dir`. */
  dir?: number;
  spread?: number;
  /** Flat pieces, like paper. */
  flat?: boolean;
  /** Air drag, 1/s. */
  drag?: number;
}

export interface Fx {
  burst(b: Burst): void;
  /** A ring that opens on the ground (or in the air) and is gone. */
  ring(x: number, y: number, z: number, color: Color3, radius: number, life?: number): void;
  update(dt: number): void;
}

const CAP: Record<BitKind, number> = { puff: 110, bit: 150, spark: 60 };
const RINGS = 8;

interface Pool {
  mesh: Mesh;
  cap: number;
  n: number;
  /** x y z, vx vy vz, spin angle, spin speed, size, age, life, gravity, drag, flat */
  s: Float32Array;
  rgb: Float32Array;
  matrices: Float32Array;
  colors: Float32Array;
}
const STRIDE = 14;

/**
 * Every small thing that flies: dust, crumbs, sparks, paper. One draw call per kind, a fixed ceiling on how many are in
 * the air, nothing allocated while playing. `amount` scales how many each burst throws (the low picture setting halves it).
 */
export function createFx(scene: Scene, amount = 1): Fx {
  const shape: Record<BitKind, Mesh> = {
    puff: CreateSphere('fxPuff', { diameter: 1, segments: 5 }, scene),
    bit: createSlab('fxBit', scene, { width: 1, depth: 1, height: 1, radius: 0.12, bevel: 0.08, side: 0.85 }),
    spark: createStar('fxSpark', scene, 0.6),
  };
  const pools = {} as Record<BitKind, Pool>;
  for (const kind of Object.keys(shape) as BitKind[]) {
    const mesh = shape[kind];
    const cap = CAP[kind];
    mesh.material = matte(scene, `fxMat${kind}`, '#ffffff', kind === 'puff' ? 0.45 : 0.3);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    const matrices = new Float32Array(cap * 16);
    const colors = new Float32Array(cap * 4).fill(1);
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    mesh.thinInstanceSetBuffer('color', colors, 4, false);
    mesh.thinInstanceCount = 0;
    mesh.setEnabled(false);
    pools[kind] = { mesh, cap, n: 0, s: new Float32Array(cap * STRIDE), rgb: new Float32Array(cap * 3), matrices, colors };
  }
  const rings = Array.from({ length: RINGS }, (_, k) => {
    const mesh = CreateTorus(`fxRing${k}`, { diameter: 2, thickness: 0.16, tessellation: 36 }, scene);
    const mat: StandardMaterial = matte(scene, `fxRingMat${k}`, '#ffffff', 0.7, 0.8);
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return { mesh, mat, age: 1, life: 1, radius: 1 };
  });
  let nextRing = 0;
  const pos = new Vector3();
  const size = new Vector3();
  const turn = new Quaternion();
  const m = new Matrix();

  const step = (p: Pool, dt: number) => {
    let k = 0;
    while (k < p.n) {
      const o = k * STRIDE;
      const s = p.s;
      s[o + 9] += dt;
      if (s[o + 9] >= s[o + 10]) {
        // Dead: the last one takes its place.
        p.n--;
        if (k < p.n) {
          s.copyWithin(o, p.n * STRIDE, (p.n + 1) * STRIDE);
          p.rgb.copyWithin(k * 3, p.n * 3, (p.n + 1) * 3);
        }
        continue;
      }
      const slow = Math.max(0, 1 - s[o + 12] * dt);
      s[o + 3] *= slow;
      s[o + 5] *= slow;
      s[o + 4] = s[o + 4] * slow - s[o + 11] * dt;
      s[o] += s[o + 3] * dt;
      s[o + 1] += s[o + 4] * dt;
      s[o + 2] += s[o + 5] * dt;
      s[o + 6] += s[o + 7] * dt;
      const q = s[o + 9] / s[o + 10];
      // Pops up at once, then shrinks faster and faster.
      const r = s[o + 8] * Math.min(1, q * 9) * (1 - q * q);
      size.setAll(r);
      if (s[o + 13] > 0) size.y = r * 0.16;
      Quaternion.RotationYawPitchRollToRef(s[o + 6], s[o + 6] * 0.7, s[o + 6] * 0.4, turn);
      Matrix.ComposeToRef(size, turn, pos.set(s[o], s[o + 1], s[o + 2]), m);
      m.copyToArray(p.matrices, k * 16);
      p.colors[k * 4] = p.rgb[k * 3];
      p.colors[k * 4 + 1] = p.rgb[k * 3 + 1];
      p.colors[k * 4 + 2] = p.rgb[k * 3 + 2];
      k++;
    }
    p.mesh.setEnabled(p.n > 0);
    p.mesh.thinInstanceCount = p.n;
    if (p.n === 0) return;
    p.mesh.thinInstanceBufferUpdated('matrix');
    p.mesh.thinInstanceBufferUpdated('color');
  };

  return {
    burst(b) {
      const p = pools[b.kind];
      const want = Math.max(1, Math.round(b.count * amount));
      for (let i = 0; i < want && p.n < p.cap; i++) {
        const o = p.n * STRIDE;
        const a = b.dir === undefined ? Math.random() * Math.PI * 2 : b.dir + (Math.random() * 2 - 1) * (b.spread ?? 0.5);
        const v = b.speed * (0.5 + Math.random() * 0.5);
        p.s.set([b.x, b.y, b.z, Math.sin(a) * v, b.up * (0.5 + Math.random() * 0.5), Math.cos(a) * v, Math.random() * 6.3, (Math.random() * 2 - 1) * 11, b.size * (0.65 + Math.random() * 0.6), 0, b.life * (0.7 + Math.random() * 0.5), b.gravity ?? 0, b.drag ?? 0, b.flat ? 1 : 0], o);
        const c = b.colors[Math.floor(Math.random() * b.colors.length)];
        p.rgb.set([c.r, c.g, c.b], p.n * 3);
        p.n++;
      }
    },
    ring(x, y, z, color, radius, life = 0.4) {
      const r = rings[nextRing++ % RINGS];
      r.mesh.position.set(x, y, z);
      r.mat.diffuseColor.copyFrom(color);
      r.mat.emissiveColor.copyFrom(color).scaleInPlace(0.7);
      r.radius = radius;
      r.life = life;
      r.age = 0;
      r.mesh.setEnabled(true);
    },
    update(dt) {
      step(pools.puff, dt);
      step(pools.bit, dt);
      step(pools.spark, dt);
      for (const r of rings) {
        if (!r.mesh.isEnabled()) continue;
        r.age += dt;
        const q = r.age / r.life;
        if (q >= 1) {
          r.mesh.setEnabled(false);
          continue;
        }
        const w = r.radius * (0.25 + 0.75 * (1 - (1 - q) * (1 - q)));
        r.mesh.scaling.set(w, 0.6 * (1 - q) + 0.1, w);
        r.mat.alpha = 0.85 * (1 - q);
      }
    },
  };
}
