import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';

export interface ScreenPoint {
  /** CSS px from the top left of the canvas. */
  x: number;
  y: number;
}
/** Writes where a point of the scene is on the page into `out`. */
export type Projector = (x: number, y: number, z: number, out: ScreenPoint) => ScreenPoint;

/** Projects points for the labels in the page that follow things in the scene. Uses the camera as it stands now. */
export function createProjector(scene: Scene, camera: Camera): Projector {
  const p = new Vector3();
  const v = new Vector3();
  const vp = new Matrix();
  return (x, y, z, out) => {
    // The size as the engine knows it. Asking the page for it here would make it lay itself out again for every label.
    const engine = scene.getEngine();
    const scale = engine.getHardwareScalingLevel();
    camera.getViewMatrix().multiplyToRef(camera.getProjectionMatrix(), vp);
    Vector3.TransformCoordinatesToRef(p.set(x, y, z), vp, v);
    out.x = ((v.x + 1) / 2) * engine.getRenderWidth() * scale;
    out.y = ((1 - v.y) / 2) * engine.getRenderHeight() * scale;
    return out;
  };
}
