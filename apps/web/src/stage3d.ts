import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import type { GameId } from '@starlight/party-sim';
import { createDiorama, type Diorama } from './diorama';
import { createBeanKit } from './scene/bean';
import { createDaylight } from './scene/sky';

/** 0..1 ease with an overshoot, for things that pop in. */
const popEase = (t: number): number => {
  if (t >= 1) return 1;
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

/** A 3D scene behind the home screen. */
export interface Stage {
  select(game: GameId | null): void;
  render(frameSec: number): void;
  dispose(): void;
}

/** The arena of the game in focus floats among the clouds and turns, beans play on it, and the camera drifts with the pointer. */
export function createStage(engine: AbstractEngine): Stage {
  const scene = new Scene(engine);
  const cam = new ArcRotateCamera('stageCam', 0.9, 1.02, 30, Vector3.Zero(), scene);
  cam.fov = 0.7;
  cam.minZ = 1;
  cam.maxZ = 250;
  cam.targetScreenOffset = new Vector2(4.6, 1.6);
  const light = createDaylight(scene, { count: 14, x: 60, y: [-22, 4], z: [-70, -16], size: [1.6, 3.6] });
  const shadows = new ShadowGenerator(1024, light.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.darkness = 0.35;
  const kit = createBeanKit(scene);

  let shown: Diorama | null = null;
  let kind: GameId | null = null;
  let age = 0;
  let clock = 0;
  let spinKick = 0;
  let turn = 0;
  let mx = 0;
  let my = 0;
  const onMove = (e: PointerEvent) => {
    mx = (e.clientX / window.innerWidth) * 2 - 1;
    my = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove);

  return {
    select(game) {
      if (game === kind) return;
      kind = game;
      age = 0;
      spinKick = 9;
      if (shown) for (const m of shown.node.getChildMeshes()) shadows.removeShadowCaster(m, false);
      shown?.dispose();
      shown = game === null ? null : createDiorama(scene, kit, game, { grid: 7, cell: 2, beans: 4 });
      if (shown) for (const m of shown.node.getChildMeshes()) if (m.name !== 'dioramaTile') shadows.addShadowCaster(m, false);
    },
    render(frameSec) {
      const dt = Math.min(frameSec, 0.05);
      clock += dt;
      age += dt;
      spinKick *= Math.pow(0.02, dt);
      light.update(dt);
      // The whole diorama pops in, floats, and turns (fast at first after a change, then slowly).
      turn += dt * (0.12 + spinKick);
      if (shown) {
        shown.node.scaling.setAll(Math.max(0.001, popEase(Math.min(1, age / 0.8))));
        shown.node.position.y = Math.sin(clock * 1.2) * 0.35;
        shown.node.rotation.y = turn;
        shown.tick(clock);
      }
      cam.alpha = 0.9 + mx * 0.25;
      cam.beta = 1.02 + my * 0.07;
      cam.radius = 33;
      scene.render();
    },
    dispose() {
      window.removeEventListener('pointermove', onMove);
      scene.dispose();
    },
  };
}
