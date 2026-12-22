import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { matte, tintVertices } from './shapes';

/** The bean of every scene: the round, the home screen, the lobby, the podium and the little portraits. */

/** Half its width and its height, m, at scale 1 (the size it has in a round). */
export const BEAN_R = 0.45;
export const BEAN_H = 1.3;

export interface Bean {
  /** Stands on y = 0, looks along +z. */
  root: TransformNode;
  /** Tilt, squash and bounce this one. */
  body: Mesh;
  eyes: Mesh;
  arms: [Mesh, Mesh];
  mat: StandardMaterial;
  setColor(c: Color3): void;
  dispose(): void;
}

/** What the arms do. `amount` 0..1 blends from hanging down. */
export type ArmPose = 'rest' | 'run' | 'push' | 'cheer' | 'fall';

export interface BeanKit {
  make(color: Color3 | string): Bean;
}

/** One kit per scene: the beans share their shapes and the material of the eyes. */
export function createBeanKit(scene: Scene): BeanKit {
  const shape = CreateCapsule('beanShape', { radius: BEAN_R, height: BEAN_H, tessellation: 24, subdivisions: 4, capSubdivisions: 8 }, scene);
  const arm = CreateCapsule('beanArm', { radius: 0.095, height: 0.5, tessellation: 10, subdivisions: 1, capSubdivisions: 4 }, scene);
  // Hangs from its shoulder.
  arm.position.y = -0.2;
  arm.bakeCurrentTransformIntoVertices();
  const parts: Mesh[] = [];
  for (const side of [-1, 1]) {
    const white = CreateSphere('w', { diameter: 0.25, segments: 10 }, scene);
    white.scaling.set(0.95, 1.18, 0.6);
    white.position.set(side * 0.155, 0, 0);
    const pupil = CreateSphere('p', { diameter: 0.125, segments: 8 }, scene);
    pupil.scaling.set(1, 1.15, 0.6);
    pupil.position.set(side * 0.145, -0.01, 0.062);
    parts.push(tintVertices(white, '#ffffff'), tintVertices(pupil, '#1b1d38'));
  }
  const eyes = Mesh.MergeMeshes(parts, true)!;
  eyes.name = 'beanEyes';
  const eyeMat = matte(scene, 'beanEyeMat', '#ffffff', 0.25);
  // The vertex colours carry black and white; the light it gives off must not wash the pupils out.
  eyes.material = eyeMat;
  for (const m of [shape, arm, eyes]) {
    m.setEnabled(false);
    m.isPickable = false;
  }
  let n = 0;
  return {
    make(color) {
      const k = n++;
      const root = new TransformNode(`bean${k}`, scene);
      const mat = matte(scene, `beanMat${k}`, color, 0.06);
      const part = (from: Mesh, name: string, parent: TransformNode): Mesh => {
        const m = from.clone(`${name}${k}`, parent);
        m.setEnabled(true);
        m.isPickable = false;
        return m;
      };
      const body = part(shape, 'beanBody', root);
      body.material = mat;
      body.position.y = BEAN_H / 2;
      const e = part(eyes, 'beanEyes', body);
      e.position.set(0, 0.23, 0.385);
      const arms = [-1, 1].map((side) => {
        const a = part(arm, `beanArm${side}`, body);
        a.material = mat;
        a.position.set(side * BEAN_R * 0.93, 0.1, 0.02);
        a.rotation.z = side * 0.32;
        return a;
      }) as [Mesh, Mesh];
      return {
        root, body, eyes: e, arms, mat,
        setColor(c) {
          mat.diffuseColor.copyFrom(c);
          mat.emissiveColor.copyFrom(c).scaleInPlace(0.06);
        },
        dispose() {
          root.dispose();
          mat.dispose();
        },
      };
    },
  };
}

/** A headband, for the team games: the bean wears its team's colour, and its own around the head. */
export function addBand(scene: Scene, b: Bean, color: Color3): Mesh {
  const band = CreateTorus('beanBand', { diameter: BEAN_R * 1.96, thickness: 0.13, tessellation: 24 }, scene);
  band.material = matte(scene, 'beanBandMat', color, 0.2);
  band.parent = b.body;
  band.position.y = 0.45;
  band.isPickable = false;
  return band;
}

/** Eases the arms toward a pose. `t`: seconds, or the running phase for 'run'; `ease` 0..1 how far this frame goes. */
export function poseArms(b: Bean, pose: ArmPose, t: number, ease = 1): void {
  b.arms.forEach((a, k) => {
    const side = k === 0 ? -1 : 1;
    let x = 0;
    let z = 0.32;
    if (pose === 'run') x = Math.sin(t) * side * 0.95;
    else if (pose === 'push') {
      x = -1.6;
      z = 0.06;
    } else if (pose === 'cheer') {
      x = -0.15;
      z = 2.62 + Math.sin(t * 9 + k) * 0.22;
    } else if (pose === 'fall') {
      x = Math.sin(t * 17 + k * 2) * 0.7;
      z = 1.9 + Math.sin(t * 13 + k) * 0.5;
    } else z = 0.32 + Math.sin(t * 2.1) * 0.05;
    a.rotation.x += (x - a.rotation.x) * ease;
    a.rotation.z += (side * z - a.rotation.z) * ease;
  });
}

/** Blinks now and then; `seed` keeps beans from blinking together. */
export function blink(b: Bean, clock: number, seed: number): void {
  const p = (clock + seed * 1.7) % (2.9 + (seed % 3) * 0.8);
  b.eyes.scaling.y = p < 0.13 ? 0.12 : 1;
}
