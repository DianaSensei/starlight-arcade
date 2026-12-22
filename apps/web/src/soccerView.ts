import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { BALL_RADIUS, GOAL_HALF, NET_X, PITCH_HALF } from '@starlight/party-sim';
import { TEAM_HEX } from './palette';
import type { Playable } from './playable';
import type { Fx } from './scene/fx';
import { matte } from './scene/shapes';

const POST_H = 2;
const BOARD_H = 0.42;

export interface SoccerView {
  render(game: Playable, dt: number): void;
  /** Team `team` scored: paper in its colour flies out of the goal. */
  goal(team: number): void;
}

const flat = matte;

/** A white ball with dark patches, as one node of two meshes. Shared with the launcher. */
export function createFootball(scene: Scene, radius: number, shadows?: ShadowGenerator): TransformNode {
  const node = new TransformNode('football', scene);
  const skin = CreateSphere('footballSkin', { diameter: radius * 2, segments: 20 }, scene);
  const white = flat(scene, 'footballWhite', new Color3(0.97, 0.97, 0.95), 0.12);
  skin.material = white;
  skin.parent = node;
  shadows?.addShadowCaster(skin);
  // The 12 corners of an icosahedron: where the dark patches of a football sit.
  const g = (1 + Math.sqrt(5)) / 2;
  const corners: Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) corners.push(new Vector3(0, a, b), new Vector3(a, b, 0), new Vector3(b, 0, a));
  const spots = corners.map((c, k) => {
    const s = CreateCylinder(`footballSpot${k}`, { height: radius * 0.1, diameter: radius * 0.66, tessellation: 5 }, scene);
    const dir = c.normalize();
    s.position.copyFrom(dir.scale(radius * 0.955));
    s.rotationQuaternion = Quaternion.FromUnitVectorsToRef(Vector3.Up(), dir, new Quaternion());
    return s;
  });
  const patches = Mesh.MergeMeshes(spots, true);
  if (patches) {
    patches.material = flat(scene, 'footballDark', new Color3(0.12, 0.13, 0.17));
    patches.parent = node;
  }
  for (const m of node.getChildMeshes()) m.isPickable = false;
  return node;
}

/** Everything the football game adds to the arena: the ball, two goals, the boards, the lines. Made once per scene, shown in that game only. */
export function createSoccerView(scene: Scene, shadows: ShadowGenerator, fx: Fx): SoccerView {
  const field = new TransformNode('pitch', scene);
  const line = flat(scene, 'pitchLine', new Color3(1, 1, 1), 0.5, 0.85);
  const board = flat(scene, 'pitchBoard', new Color3(0.93, 0.97, 1), 0.25, 0.5);
  const white = flat(scene, 'goalPost', new Color3(1, 1, 1), 0.25);
  const add = (m: Mesh, mat: StandardMaterial, x: number, y: number, z: number): Mesh => {
    m.material = mat;
    m.parent = field;
    m.position.set(x, y, z);
    m.isPickable = false;
    return m;
  };
  const box = (width: number, height: number, depth: number) => CreateBox('pitchBox', { width, height, depth }, scene);
  add(box(0.12, 0.02, PITCH_HALF * 2), line, 0, 0.012, 0);
  const ring = CreateTorus('pitchRing', { diameter: 4, thickness: 0.12, tessellation: 40 }, scene);
  ring.scaling.y = 0.15;
  add(ring, line, 0, 0.012, 0);
  for (const side of [-1, 1]) {
    add(box(PITCH_HALF * 2, BOARD_H, 0.12), board, 0, BOARD_H / 2, side * (PITCH_HALF + 0.02));
    const own = Color3.FromHexString(TEAM_HEX[side < 0 ? 0 : 1]);
    const net = flat(scene, `goalNet${side}`, Color3.Lerp(own, Color3.White(), 0.35), 0.35, 0.3);
    net.backFaceCulling = false;
    const post = flat(scene, `goalFrame${side}`, own, 0.35);
    add(box(0.12, 0.02, GOAL_HALF * 2), post, side * PITCH_HALF, 0.012, 0);
    add(box(0.06, POST_H, GOAL_HALF * 2), net, side * NET_X, POST_H / 2, 0);
    for (const z of [-1, 1]) {
      const len = PITCH_HALF - GOAL_HALF;
      add(box(0.12, BOARD_H, len), board, side * (PITCH_HALF + 0.02), BOARD_H / 2, z * (GOAL_HALF + len / 2));
      const p = CreateCylinder('post', { height: POST_H, diameter: 0.2, tessellation: 12 }, scene);
      shadows.addShadowCaster(add(p, post, side * PITCH_HALF, POST_H / 2, z * GOAL_HALF));
      add(box(NET_X - PITCH_HALF, POST_H, 0.06), net, side * ((PITCH_HALF + NET_X) / 2), POST_H / 2, z * GOAL_HALF);
    }
    const bar = CreateCylinder('bar', { height: GOAL_HALF * 2 + 0.2, diameter: 0.2, tessellation: 12 }, scene);
    bar.rotation.x = Math.PI / 2;
    shadows.addShadowCaster(add(bar, white, side * PITCH_HALF, POST_H, 0));
  }
  const ball = createFootball(scene, BALL_RADIUS, shadows);
  ball.rotationQuaternion = Quaternion.Identity();
  const paper = TEAM_HEX.map((h) => [h, h, '#ffffff', '#ffd23c'].map((c) => Color3.FromHexString(c)));
  field.setEnabled(false);
  ball.setEnabled(false);
  const axis = new Vector3();
  const turn = new Quaternion();
  let lastX = 0;
  let lastZ = 0;

  return {
    goal(team) {
      const x = team === 0 ? PITCH_HALF : -PITCH_HALF;
      for (const z of [-GOAL_HALF, 0, GOAL_HALF]) fx.burst({ kind: 'bit', x, y: 1.2, z, count: 24, colors: paper[team], speed: 6, up: 13, size: 0.34, life: 1.9, gravity: 11, drag: 0.9, flat: true });
      fx.ring(x, 0.3, 0, paper[team][0], 3.4, 0.6);
    },
    render(game, dt) {
      const at = game.ball;
      field.setEnabled(game.game === 'soccer' && game.tiles.length > 0);
      ball.setEnabled(!!at);
      if (at) {
        // Rolling: turned by the way it moved, about the axis across it. A jump (the kick-off) is not a roll.
        const dx = at.x - lastX;
        const dz = at.z - lastZ;
        const d = Math.hypot(dx, dz);
        if (d > 1e-5 && d < 2) {
          axis.set(dz / d, 0, -dx / d);
          Quaternion.RotationAxisToRef(axis, d / BALL_RADIUS, turn);
          turn.multiplyToRef(ball.rotationQuaternion ?? Quaternion.Identity(), ball.rotationQuaternion ?? turn);
        }
        lastX = at.x;
        lastZ = at.z;
        ball.position.set(at.x, BALL_RADIUS, at.z);
      }
    },
  };
}
