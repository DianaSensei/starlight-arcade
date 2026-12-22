import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';

/** The shapes the world is made of: matte, chunky, rounded. */

/** A matte material. `glow` adds that share of its own colour as light, so it stays bright in the shade. */
export function matte(scene: Scene, name: string, color: Color3 | string, glow = 0, alpha = 1): StandardMaterial {
  const c = typeof color === 'string' ? Color3.FromHexString(color) : color;
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = c.clone();
  m.emissiveColor = c.scale(glow);
  m.specularColor = Color3.Black();
  m.alpha = alpha;
  return m;
}

function build(name: string, scene: Scene, positions: number[], indices: number[], colors?: number[]): Mesh {
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  if (colors) vd.colors = colors;
  const m = new Mesh(name, scene);
  vd.applyToMesh(m);
  m.isPickable = false;
  return m;
}

/** The outline of a rounded rectangle, counter-clockwise seen from above, `inset` in from the edge. */
function outline(w: number, d: number, r: number, inset: number, seg: number): [number, number][] {
  const pts: [number, number][] = [];
  const rr = Math.max(0.001, r - inset);
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let k = 0; k <= seg; k++) {
      const a = ((a0 + k / seg) * Math.PI) / 2;
      pts.push([sx * (w / 2 - r) + Math.cos(a) * rr, sz * (d / 2 - r) + Math.sin(a) * rr]);
    }
  }
  return pts;
}

/**
 * A flat slab with rounded corners and a soft top edge; its top is at y = 0. `side` darkens the sides (as vertex colours,
 * which multiply with the colour of the material and of a thin instance).
 */
export function createSlab(name: string, scene: Scene, o: { width: number; depth: number; height: number; radius?: number; bevel?: number; side?: number }): Mesh {
  const { width, depth, height, radius = 0.22, bevel = 0.07, side = 0.74 } = o;
  const seg = 3;
  const inner = outline(width, depth, radius, bevel, seg);
  const outer = outline(width, depth, radius, 0, seg);
  const n = inner.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const col: number[] = [];
  const ring = (pts: [number, number][], y: number, shade: number): number => {
    const at = pos.length / 3;
    for (const [x, z] of pts) {
      pos.push(x, y, z);
      col.push(shade, shade, shade, 1);
    }
    return at;
  };
  const band = (a: number, b: number) => {
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      idx.push(a + k, a + k2, b + k, a + k2, b + k2, b + k);
    }
  };
  // Each part has its own points, so the edges between them stay crisp.
  const top = ring(inner, 0, 1);
  for (let k = 1; k < n - 1; k++) idx.push(top, top + k + 1, top + k);
  band(ring(inner, 0, 1.04), ring(outer, -bevel, 1.04));
  band(ring(outer, -bevel, side), ring(outer, -height, side * 0.82));
  // Wound either way, the faces must look outward: checked once against the top, which points up.
  const m = build(name, scene, pos, idx, col);
  const normals = m.getVerticesData(VertexBuffer.NormalKind)!;
  if (normals[1] < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    m.dispose();
    return build(name, scene, pos, idx, col);
  }
  return m;
}

/** A cushion-like solid from a flat outline (x, y) that its own middle can see all of: the star, the shield, the badge. */
function cushion(name: string, scene: Scene, pts: [number, number][], thick: number, puff: number): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = pts.length;
  const tri = (a: number[], b: number[], c: number[]) => {
    const at = pos.length / 3;
    pos.push(...a, ...b, ...c);
    idx.push(at, at + 1, at + 2);
  };
  for (let k = 0; k < n; k++) {
    const [ax, ay] = pts[k];
    const [bx, by] = pts[(k + 1) % n];
    const h = thick / 2;
    tri([0, 0, -h - puff], [bx, by, -h], [ax, ay, -h]);
    tri([0, 0, h + puff], [ax, ay, h], [bx, by, h]);
    tri([ax, ay, -h], [bx, by, -h], [bx, by, h]);
    tri([ax, ay, -h], [bx, by, h], [ax, ay, h]);
  }
  const m = build(name, scene, pos, idx);
  // Outward check on the first front face, as in the slab.
  const normals = m.getVerticesData(VertexBuffer.NormalKind)!;
  if (normals[2] > 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    m.dispose();
    return build(name, scene, pos, idx);
  }
  return m;
}

/** A plump five-pointed star standing up, `r` from its middle to a tip. */
export function createStar(name: string, scene: Scene, r: number): Mesh {
  const pts: [number, number][] = Array.from({ length: 10 }, (_, k) => {
    const a = Math.PI / 2 + (k * Math.PI) / 5;
    const q = k % 2 ? r * 0.52 : r;
    return [Math.cos(a) * q, Math.sin(a) * q];
  });
  return cushion(name, scene, pts, r * 0.34, r * 0.2);
}

/** Lightning: the speed power. Two slanted halves, so it needs no triangulation. */
function createBolt(name: string, scene: Scene, r: number): Mesh {
  const half = (s: number): [number, number][] => [[0.1, 1], [-0.62, -0.12], [-0.02, -0.12], [0.34, 0.24]].map(([x, y]) => [x * r * s, y * r * s]);
  const place = (m: Mesh, pts: [number, number][], cx: number, cy: number): Mesh => {
    void pts;
    m.position.set(cx, cy, 0);
    m.bakeCurrentTransformIntoVertices();
    return m;
  };
  const make = (s: number, k: number): Mesh => {
    const pts = half(s);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return place(cushion(`${name}${k}`, scene, pts.map(([x, y]) => [x - cx, y - cy]), r * 0.36, r * 0.05), pts, cx, cy);
  };
  return Mesh.MergeMeshes([make(1, 0), make(-1, 1)], true)!;
}

function createShield(name: string, scene: Scene, r: number): Mesh {
  const right: [number, number][] = [[0, 1], [0.42, 0.86], [0.84, 0.72], [0.82, 0.1], [0.58, -0.48], [0, -1]];
  const left = right.slice(1, -1).map(([x, y]): [number, number] => [-x, y]).reverse();
  return cushion(name, scene, [...right, ...left].map(([x, y]) => [x * r, y * r]), r * 0.3, r * 0.22);
}

/** A boxing glove: the strong shove. */
function createGlove(name: string, scene: Scene, r: number): Mesh {
  const tint = (m: Mesh, c: Color3): Mesh => {
    const n = m.getTotalVertices();
    const col = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b, 1], k * 4);
    m.setVerticesData(VertexBuffer.ColorKind, col);
    return m;
  };
  const body = Color3.White();
  const cuff = new Color3(1, 2.2, 6);
  const fist = CreateSphere('f', { diameter: r * 1.5, segments: 10 }, scene);
  fist.scaling.set(1, 0.95, 1.05);
  fist.position.y = r * 0.3;
  const thumb = CreateSphere('t', { diameter: r * 0.66, segments: 8 }, scene);
  thumb.scaling.y = 1.35;
  thumb.position.set(-r * 0.72, r * 0.18, -r * 0.18);
  const wrist = CreateCylinder('w', { diameterTop: r * 0.95, diameterBottom: r * 1.15, height: r * 0.5, tessellation: 18 }, scene);
  wrist.position.y = -r * 0.62;
  const m = Mesh.MergeMeshes([tint(fist, body), tint(thumb, body), tint(wrist, cuff)], true)!;
  m.name = name;
  return m;
}

/** The power-ups by kind (POWER_* in party-sim), each its own shape: lightning, shield, glove. */
export function createPowerShape(name: string, scene: Scene, kind: number, r: number): Mesh {
  const m = kind === 1 ? createBolt(name, scene, r * 1.15) : kind === 2 ? createShield(name, scene, r) : createGlove(name, scene, r);
  m.isPickable = false;
  return m;
}

/** A crown of five points. */
export function createCrown(name: string, scene: Scene, r: number): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 20;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const high = k % 4 === 0 ? r * 1.15 : k % 4 === 2 ? r * 0.5 : r * 0.78;
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * r * 1.18, high, Math.sin(a) * r * 1.18);
  }
  for (let k = 0; k < N; k++) {
    const a = k * 2;
    const b = ((k + 1) % N) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  return build(name, scene, pos, idx);
}

/** Paints the whole mesh one colour by its vertices, so differently coloured parts can be merged into one draw. */
export function tintVertices(m: Mesh, color: Color3 | string): Mesh {
  const c = typeof color === 'string' ? Color3.FromHexString(color) : color;
  const n = m.getTotalVertices();
  const col = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b, 1], k * 4);
  m.setVerticesData(VertexBuffer.ColorKind, col);
  return m;
}
