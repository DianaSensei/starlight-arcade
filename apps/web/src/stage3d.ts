import '@babylonjs/core/Materials/standardMaterial.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import type { GameId } from '@starlight/party-sim';
import { gameProps, type DioramaTick } from './diorama';
import { gameInfo } from './games';
import { BEAN_HEX } from './palette';

const GRID = 7;
const CELL = 2;
const TILES = ['#7fd6c2', '#5fbfae', '#98e0cf'].map((c) => Color3.FromHexString(c));
const WARN = new Color3(1, 0.42, 0.22);

/** 0..1 ease with an overshoot, for things that pop in. */
const popEase = (t: number): number => {
  if (t >= 1) return 1;
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** A stable pseudo-random number in 0..1 from an integer (no Math.random: the picture is the same every time). */
const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

interface Runner {
  node: TransformNode;
  radius: number;
  speed: number;
  phase: number;
}
interface Tile {
  mesh: Mesh;
  mat: StandardMaterial;
  base: Color3;
  seed: number;
  x: number;
}

export interface Stage {
  select(game: GameId | null): void;
  render(frameSec: number): void;
  dispose(): void;
}

/**
 * A live 3D diorama behind the launcher: the arena of the game in focus floats and turns, beans run and hop on it, and the
 * camera drifts with the pointer. Changing the focus pops a new one in. Built from simple shapes, no model files.
 */
export function createStage(engine: AbstractEngine): Stage {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.027, 0.02, 0.09, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.012;
  scene.fogColor = new Color3(0.027, 0.02, 0.09);

  const cam = new ArcRotateCamera('stageCam', 0.9, 1.0, 30, Vector3.Zero(), scene);
  cam.fov = 0.7;
  cam.minZ = 1;
  cam.maxZ = 200;
  cam.targetScreenOffset = new Vector2(-0.22, -0.02);

  const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.4;
  hemi.diffuse = new Color3(0.75, 0.8, 1);
  hemi.groundColor = new Color3(0.2, 0.1, 0.35);
  const rim = new PointLight('rim', new Vector3(-14, 10, 12), scene);
  rim.intensity = 1.1;
  const key = new PointLight('key', new Vector3(10, 18, -8), scene);
  key.intensity = 0.9;
  key.diffuse = new Color3(1, 0.95, 0.85);

  const root = new TransformNode('diorama', scene);
  const eyeWhite = new StandardMaterial('ew', scene);
  eyeWhite.diffuseColor = Color3.White();
  eyeWhite.emissiveColor = new Color3(0.6, 0.6, 0.6);
  eyeWhite.specularColor = Color3.Black();
  const eyeDark = new StandardMaterial('ed', scene);
  eyeDark.diffuseColor = new Color3(0.05, 0.05, 0.1);
  eyeDark.specularColor = Color3.Black();

  let tint = Color3.FromHexString('#28e7ff');
  let tiles: Tile[] = [];
  let runners: Runner[] = [];
  let spinners: Mesh[] = [];
  let bar: Mesh | null = null;
  let props: DioramaTick | null = null;
  let kind: GameId | null = null;
  let age = 0;
  let clock = 0;
  let spinKick = 0;
  let mx = 0;
  let my = 0;
  const onMove = (e: PointerEvent) => {
    mx = (e.clientX / window.innerWidth) * 2 - 1;
    my = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove);

  const clearDiorama = () => {
    for (const c of root.getChildren().slice()) c.dispose(false, true);
    tiles = [];
    runners = [];
    spinners = [];
    bar = null;
    props = null;
  };

  const bean = (k: number): TransformNode => {
    const n = new TransformNode(`bean${k}`, scene);
    n.parent = root;
    const mat = new StandardMaterial(`bm${k}`, scene);
    const c = Color3.FromHexString(BEAN_HEX[k % BEAN_HEX.length]);
    mat.diffuseColor = c;
    mat.emissiveColor = c.scale(0.22);
    mat.specularColor = new Color3(0.3, 0.3, 0.3);
    const body = CreateCapsule(`body${k}`, { height: 2.1, radius: 0.85, tessellation: 14, subdivisions: 2 }, scene);
    body.material = mat;
    body.parent = n;
    body.position.y = 1.05;
    for (const sx of [-0.33, 0.33]) {
      const w = CreateSphere(`ew${k}${sx}`, { diameter: 0.5, segments: 8 }, scene);
      w.material = eyeWhite;
      w.parent = n;
      w.position.set(sx, 1.55, 0.7);
      const p = CreateSphere(`ep${k}${sx}`, { diameter: 0.24, segments: 6 }, scene);
      p.material = eyeDark;
      p.parent = n;
      p.position.set(sx, 1.55, 0.93);
    }
    return n;
  };

  const build = (game: GameId) => {
    clearDiorama();
    const half = (GRID * CELL) / 2;
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const mesh = CreateBox(`t${i}_${j}`, { width: CELL - 0.1, depth: CELL - 0.1, height: 1.2 }, scene);
        mesh.parent = root;
        mesh.position.set(-half + CELL / 2 + i * CELL, -0.6, -half + CELL / 2 + j * CELL);
        const mat = new StandardMaterial(`tm${i}_${j}`, scene);
        const base = TILES[(i + 2 * j) % TILES.length];
        mat.diffuseColor = base.clone();
        mat.emissiveColor = base.scale(0.12);
        mat.specularColor = Color3.Black();
        mesh.material = mat;
        tiles.push({ mesh, mat, base, seed: i * 17 + j * 31 + 5, x: mesh.position.x });
      }
    }
    // A glowing slab under the arena, in the colour of the game.
    const slab = CreateCylinder('slab', { diameter: GRID * CELL * 1.18, height: 0.4, tessellation: 48 }, scene);
    slab.parent = root;
    slab.position.y = -1.9;
    const sm = new StandardMaterial('slabm', scene);
    sm.diffuseColor = tint.scale(0.2);
    sm.emissiveColor = tint.scale(0.55);
    sm.specularColor = Color3.Black();
    slab.material = sm;
    for (let k = 0; k < 4; k++) runners.push({ node: bean(k), radius: 3 + k * 1.6, speed: (k % 2 ? 1 : -1) * (0.5 + k * 0.12), phase: k * 1.7 });
    if (game === 'stars') {
      const gold = new StandardMaterial('gold', scene);
      gold.diffuseColor = new Color3(1, 0.82, 0.2);
      gold.emissiveColor = new Color3(0.9, 0.62, 0.08);
      gold.specularColor = Color3.Black();
      for (let k = 0; k < 7; k++) {
        const s = CreatePolyhedron(`star${k}`, { type: 1, size: 0.75 }, scene);
        s.material = gold;
        s.parent = root;
        const a = k * 2.4;
        s.position.set(Math.cos(a) * (3 + (k % 3) * 2.4), 1.4, Math.sin(a) * (3 + (k % 3) * 2.4));
        spinners.push(s);
      }
    }
    if (game === 'sweep') {
      const hub = CreateCylinder('hub', { diameter: 2, height: 1.6, tessellation: 24 }, scene);
      hub.parent = root;
      hub.position.y = 0.8;
      const bm = new StandardMaterial('barm', scene);
      bm.diffuseColor = new Color3(0.95, 0.4, 0.25);
      bm.emissiveColor = new Color3(0.5, 0.15, 0.08);
      bm.specularColor = Color3.Black();
      hub.material = bm;
      bar = CreateBox('bar', { width: GRID * CELL * 0.9, height: 0.7, depth: 0.7 }, scene);
      bar.parent = root;
      bar.position.y = 0.9;
      bar.material = bm;
    }
    props = gameProps(scene, game, { parent: root, cell: CELL, runners, colors: runners.map((_, k) => Color3.FromHexString(BEAN_HEX[k % BEAN_HEX.length])), tiles });
  };

  const setTint = (c: Color3) => {
    tint = c;
    rim.diffuse = c;
  };

  return {
    select(game) {
      if (game === kind) return;
      kind = game;
      age = 0;
      spinKick = 9;
      if (game === null) return clearDiorama();
      setTint(Color3.FromHexString(gameInfo(game).accent));
      build(game);
    },
    render(dt) {
      dt = Math.min(dt, 0.05);
      clock += dt;
      age += dt;
      spinKick *= Math.pow(0.02, dt);
      // The whole diorama pops in, floats, and turns (fast at first after a change, then slowly).
      const pop = popEase(Math.min(1, age / 0.9));
      root.scaling.setAll(Math.max(0.001, pop));
      root.position.y = Math.sin(clock * 1.2) * 0.35;
      root.rotation.y += dt * (0.12 + spinKick);
      cam.alpha = 0.9 + mx * 0.25;
      cam.beta = 1.02 + my * 0.07;
      cam.radius = 40 - pop * 3;
      rim.intensity = 1 + 0.25 * Math.sin(clock * 2);
      for (const r of runners) {
        const a = clock * r.speed + r.phase;
        const x = Math.cos(a) * r.radius;
        const z = Math.sin(a) * r.radius;
        const hop = Math.abs(Math.sin(clock * 5 + r.phase * 3));
        r.node.position.set(x, hop * 1.1, z);
        r.node.rotation.y = -a + (r.speed > 0 ? 0 : Math.PI) + (r.speed > 0 ? -Math.PI / 2 : Math.PI / 2);
        r.node.scaling.set(1 + (1 - hop) * 0.06, 1 - (1 - hop) * 0.08, 1 + (1 - hop) * 0.06);
      }
      for (const [k, s] of spinners.entries()) {
        s.rotation.y += dt * 2.4;
        s.position.y = 1.5 + Math.sin(clock * 2 + k) * 0.35;
      }
      if (bar) bar.rotation.y = clock * 1.3;
      props?.(clock);
      if (kind === 'collapse') {
        // Tiles shake orange, drop away and come back: each on its own slow cycle.
        for (const t of tiles) {
          const cycle = 7 + hash(t.seed) * 6;
          const p = ((clock + hash(t.seed + 1) * cycle) % cycle) / cycle;
          const warn = p > 0.62 && p < 0.78;
          const fall = p >= 0.78 && p < 0.97;
          t.mesh.position.y = fall ? -0.6 - Math.pow((p - 0.78) * 22, 2) * 0.2 : -0.6;
          t.mesh.position.x = t.x + (warn ? (hash(Math.floor(clock * 30) + t.seed) - 0.5) * 0.18 : 0);
          t.mesh.visibility = fall ? Math.max(0, 1 - (p - 0.78) * 6) : 1;
          const c = warn || fall ? WARN : t.base;
          t.mat.diffuseColor.copyFrom(c);
          t.mat.emissiveColor.copyFrom(c.scale(warn ? 0.45 : 0.12));
        }
      }
      scene.render();
    },
    dispose() {
      window.removeEventListener('pointermove', onMove);
      scene.dispose();
    },
  };
}
