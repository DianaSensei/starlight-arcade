import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { matte } from './shapes';

/** The daylight every scene shares: a blue sky, drifting clouds, a warm sun from the left. */

/** Colour of the sky by elevation in degrees. The arena is seen from high above, so the part below the horizon matters too. */
const SKY: readonly [number, string][] = [[-90, '#dff3ff'], [-68, '#b9e1fd'], [-44, '#69bdf5'], [-24, '#8ccff9'], [-4, '#d9f0ff'], [6, '#d3edff'], [34, '#79c6f8'], [90, '#3f9fe9']];

function skyColor(deg: number, out: Color3): void {
  let k = 0;
  while (k < SKY.length - 2 && deg > SKY[k + 1][0]) k++;
  const [a, ca] = SKY[k];
  const [b, cb] = SKY[k + 1];
  Color3.LerpToRef(Color3.FromHexString(ca), Color3.FromHexString(cb), Math.max(0, Math.min(1, (deg - a) / (b - a))), out);
}

/** A stable pseudo-random number in 0..1 from an integer, so a scene looks the same every time. */
export const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export interface CloudField {
  count: number;
  /** The box they drift through, m. */
  x: number;
  y: [number, number];
  z: [number, number];
  /** Size of one cloud, m. */
  size: [number, number];
  /** Tint: far below the arena they are part of the sky, not something to look at. */
  color?: string;
}

export interface Daylight {
  sun: DirectionalLight;
  hemi: HemisphericLight;
  update(dt: number): void;
}

export function createDaylight(scene: Scene, clouds: CloudField): Daylight {
  scene.clearColor = new Color4(0.55, 0.78, 0.96, 1);
  // Together they give a face turned up its own colour, no brighter: the old lights washed the floor out to white.
  const hemi = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.62;
  hemi.diffuse = new Color3(0.94, 0.97, 1);
  hemi.groundColor = new Color3(0.56, 0.62, 0.78);
  const sun = new DirectionalLight('sun', new Vector3(-0.42, -1, 0.42).normalize(), scene);
  sun.position = new Vector3(18, 40, -18);
  sun.intensity = 0.5;
  sun.diffuse = new Color3(1, 0.95, 0.84);

  const dome = CreateSphere('skyDome', { diameter: 180, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
  const p = dome.getVerticesData(VertexBuffer.PositionKind)!;
  const col = new Float32Array((p.length / 3) * 4);
  const c = new Color3();
  for (let k = 0; k < p.length / 3; k++) {
    skyColor((Math.asin(Math.max(-1, Math.min(1, p[k * 3 + 1] / 90))) * 180) / Math.PI, c);
    col.set([c.r, c.g, c.b, 1], k * 4);
  }
  dome.setVerticesData(VertexBuffer.ColorKind, col);
  const sky = matte(scene, 'skyMat', '#ffffff', 1);
  sky.disableLighting = true;
  sky.fogEnabled = false;
  dome.material = sky;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.alwaysSelectAsActiveMesh = true;

  // One cloud of a few balls, drawn many times in one call.
  const balls = [[0, 0, 0, 2.4], [1.5, -0.15, 0.2, 1.8], [-1.55, -0.2, -0.1, 1.7], [0.7, 0.55, -0.3, 1.6], [-0.65, 0.42, 0.35, 1.5], [2.5, -0.4, 0, 1.1], [-2.5, -0.4, 0.1, 1.05]].map(([x, y, z, d]) => {
    const m = CreateSphere('puff', { diameter: d, segments: 7 }, scene);
    m.position.set(x, y, z);
    m.scaling.y = 0.78;
    return m;
  });
  const cloud = Mesh.MergeMeshes(balls, true)!;
  cloud.name = 'clouds';
  cloud.material = matte(scene, 'cloudMat', clouds.color ?? '#ffffff', 0.34);
  cloud.isPickable = false;
  cloud.alwaysSelectAsActiveMesh = true;
  const spots = Array.from({ length: clouds.count }, (_, k) => {
    const s = clouds.size[0] + hash(k + 21) * (clouds.size[1] - clouds.size[0]);
    return {
      x: (((k + 0.5) / clouds.count) * 2 - 1) * clouds.x,
      y: clouds.y[0] + hash(k + 3) * (clouds.y[1] - clouds.y[0]),
      z: clouds.z[0] + hash(k * 5 + 11) * (clouds.z[1] - clouds.z[0]),
      s,
      turn: Quaternion.RotationYawPitchRoll(hash(k + 40) * 0.9 - 0.45, 0, 0),
      speed: 0.35 + hash(k + 60) * 0.55,
    };
  });
  const data = new Float32Array(spots.length * 16);
  const at = new Vector3();
  const size = new Vector3();
  const mat = new Matrix();
  const write = () => {
    spots.forEach((s, k) => {
      Matrix.ComposeToRef(size.setAll(s.s), s.turn, at.set(s.x, s.y, s.z), mat);
      mat.copyToArray(data, k * 16);
    });
  };
  write();
  cloud.thinInstanceSetBuffer('matrix', data, 16, false);
  return {
    sun,
    hemi,
    update(dt) {
      for (const s of spots) {
        s.x += s.speed * dt;
        if (s.x > clouds.x + 6) s.x = -clouds.x - 6;
      }
      write();
      cloud.thinInstanceBufferUpdated('matrix');
    },
  };
}
