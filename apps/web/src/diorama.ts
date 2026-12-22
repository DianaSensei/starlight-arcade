import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GameId } from '@starlight/party-sim';
import { TEAM_HEX } from './palette';
import { createFootball } from './soccerView';

/** What a launcher scene already has that a game's props play with. */
export interface DioramaParts {
  parent: TransformNode;
  /** Edge of one floor tile in this scene: everything is sized from it. */
  cell: number;
  /** Beans running about, moved by the scene itself. */
  runners: readonly { node: TransformNode }[];
  /** The colour of each of them. */
  colors: readonly Color3[];
  tiles: readonly { mesh: Mesh; mat: StandardMaterial; base: Color3 }[];
}

/** Moves the props of one game; `clock` is seconds since the scene started. */
export type DioramaTick = (clock: number) => void;

/** The things that tell the newer games apart on the launcher's little arenas (stage and plaza), or null when a game has none here. */
export function gameProps(scene: Scene, game: GameId, d: DioramaParts): DioramaTick | null {
  if (game === 'bomb') return bombProps(scene, d);
  if (game === 'paint') return paintProps(d);
  if (game === 'soccer') return soccerProps(scene, d);
  return null;
}

function glowing(scene: Scene, name: string, c: Color3, glow: number): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = c;
  m.emissiveColor = c.scale(glow);
  m.specularColor = Color3.Black();
  return m;
}

/** The tile under each bean takes a colour, and keeps it until another bean comes by. */
function paintProps(d: DioramaParts): DioramaTick {
  return () => {
    d.runners.forEach((r, k) => {
      const p = r.node.position;
      const t = d.tiles.find((q) => Math.abs(q.mesh.position.x - p.x) < d.cell / 2 && Math.abs(q.mesh.position.z - p.z) < d.cell / 2);
      if (!t) return;
      const c = d.colors[k];
      t.mat.diffuseColor.copyFrom(c);
      t.mat.emissiveColor.copyFrom(c).scaleInPlace(0.3);
    });
  };
}

/** A pitch: green tiles, a goal at each end, and a football that goes from bean to bean. */
function soccerProps(scene: Scene, d: DioramaParts): DioramaTick {
  d.tiles.forEach((t) => {
    const c = Color3.FromHexString(Math.round(t.mesh.position.x / d.cell) % 2 === 0 ? '#6fcf67' : '#5fbf5a');
    t.base = c; // not copied into the old one: the tiles of all scenes share those
    t.mat.diffuseColor.copyFrom(c);
    t.mat.emissiveColor.copyFrom(c).scaleInPlace(0.12);
  });
  const reach = Math.max(...d.tiles.map((t) => Math.abs(t.mesh.position.x)));
  const top = Math.max(...d.tiles.map((t) => t.mesh.position.y));
  for (const side of [-1, 1]) {
    const frame = glowing(scene, `propGoal${side}`, Color3.FromHexString(TEAM_HEX[side < 0 ? 0 : 1]), 0.5);
    const bar = (w: number, h: number, z: number, y: number) => {
      const m = CreateBox('propBar', { width: d.cell * 0.12, height: h, depth: w }, scene);
      m.parent = d.parent;
      m.position.set(side * reach, top + y, z);
      m.material = frame;
    };
    for (const z of [-1, 1]) bar(d.cell * 0.12, d.cell * 1.3, z * d.cell * 1.1, d.cell * 0.9);
    bar(d.cell * 2.32, d.cell * 0.12, 0, d.cell * 1.55);
  }
  const ball = createFootball(scene, d.cell * 0.42);
  ball.parent = d.parent;
  const HOLD = 1.1;
  return (clock) => {
    const n = Math.floor(clock / HOLD);
    const t = clock / HOLD - n;
    const at = d.runners[n % d.runners.length].node.position;
    const next = d.runners[(n + 1) % d.runners.length].node.position;
    // Eased: kicked hard, slowing down on its way to the next bean.
    const f = 1 - (1 - t) * (1 - t);
    ball.position.set(at.x + (next.x - at.x) * f, at.y + d.cell * 0.42, at.z + (next.z - at.z) * f);
    ball.rotation.set(clock * 5, clock * 1.3, 0);
  };
}

/** A blinking bomb that hops from bean to bean. */
function bombProps(scene: Scene, d: DioramaParts): DioramaTick {
  const node = new TransformNode('propBomb', scene);
  node.parent = d.parent;
  const shell = glowing(scene, 'propShell', new Color3(0.14, 0.14, 0.2), 0);
  const ball = CreateSphere('propBall', { diameter: d.cell * 0.62, segments: 14 }, scene);
  ball.parent = node;
  ball.material = shell;
  const cap = CreateCylinder('propCap', { height: d.cell * 0.12, diameter: d.cell * 0.2, tessellation: 10 }, scene);
  cap.parent = node;
  cap.position.y = d.cell * 0.33;
  cap.material = glowing(scene, 'propCapM', new Color3(0.8, 0.62, 0.3), 0.3);
  const spark = CreateSphere('propSpark', { diameter: d.cell * 0.16, segments: 6 }, scene);
  spark.parent = node;
  spark.position.y = d.cell * 0.46;
  spark.material = glowing(scene, 'propSparkM', new Color3(1, 0.8, 0.25), 1.4);
  const HOLD = 2.4;
  return (clock) => {
    const n = Math.floor(clock / HOLD);
    const t = clock / HOLD - n;
    const at = d.runners[n % d.runners.length].node.position;
    const next = d.runners[(n + 1) % d.runners.length].node.position;
    // Held most of the time, then a quick arc to the next bean.
    const f = Math.max(0, (t - 0.86) / 0.14);
    const up = d.cell * 1.45;
    node.position.set(at.x + (next.x - at.x) * f, at.y + (next.y - at.y) * f + up + Math.sin(f * Math.PI) * d.cell * 0.6, at.z + (next.z - at.z) * f);
    const hot = 0.5 + 0.5 * Math.sin(clock * (6 + t * 16));
    shell.emissiveColor.set(0.9 * hot, 0.12 * hot, 0.05 * hot);
    node.scaling.setAll(1 + hot * 0.12);
  };
}
