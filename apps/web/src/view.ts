import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { EVENT_QUAKE, EVENT_WIND, SWEEP_HALF_WIDTH, SWEEP_HUB, SWEEP_REACH, sweepBars, WIND_DIRS, type RoundEvent } from '@starlight/party-sim';
import { createBombView } from './bombView';
import { striped } from './diorama';
import type { Playable } from './playable';
import { createBeans } from './scene/beans';
import { createFloor } from './scene/floor';
import { createFx } from './scene/fx';
import { createPickups } from './scene/pickups';
import { createProjector, type Projector } from './scene/project';
import { matte } from './scene/shapes';
import { createDaylight } from './scene/sky';
import { createSoccerView } from './soccerView';
import type { Quality } from './store';

/** Half the width of the ground the camera frames at the middle of the arena, m. */
const VIEW_HALF_WIDTH = 14.4;
const CAMERA_FOV = 0.66;
const CAMERA_PITCH = (55 * Math.PI) / 180;
/** Seconds the camera takes to fly in at the start of a round. */
const FLY_IN = 1.5;

export interface View {
  render(game: Playable, frameSec: number): void;
  /** Where a point of the arena is on the page now, CSS px. */
  project: Projector;
  dispose(): void;
  scene: Scene;
  /** Called for every event of the round as it is drawn, with whether it is about the local player (for sounds). */
  onGameEvent: ((e: RoundEvent, mine: boolean) => void) | null;
}

/** The arena and everything that happens on it. */
export function createView(engine: AbstractEngine, quality: Quality = 'normal'): View {
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const hooks: { onGameEvent: View['onGameEvent'] } = { onGameEvent: null };

  const camera = new FreeCamera('cam', new Vector3(0, 0, 0), scene);
  camera.fov = CAMERA_FOV;
  camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
  camera.minZ = 1;
  camera.maxZ = 250;
  const dist = VIEW_HALF_WIDTH / Math.tan(CAMERA_FOV / 2);
  const camBase = new Vector3(0, dist * Math.sin(CAMERA_PITCH), -dist * Math.cos(CAMERA_PITCH));
  // It starts low and close, and rises to its place.
  const camFrom = new Vector3(5, dist * 0.3, -dist * 0.72);
  camera.position.copyFrom(camBase);
  camera.setTarget(Vector3.Zero());

  const light = createDaylight(scene, { count: 16, x: 62, y: [-52, -34], z: [-30, 56], size: [1.8, 3.8], color: '#b4daf8' });
  const shadows = new ShadowGenerator(quality === 'high' ? 2048 : 1024, light.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.001;
  shadows.darkness = 0.3;

  const fx = createFx(scene, quality === 'low' ? 0.5 : 1);
  const floor = createFloor(scene);
  const beans = createBeans(scene, shadows, fx);
  const pickups = createPickups(scene, shadows, fx);
  const bombView = createBombView(scene, shadows, fx);
  const soccerView = createSoccerView(scene, shadows, fx);

  // Mid-round events: wind streaks drift across the arena while it blows.
  const windMat = matte(scene, 'windMat', '#ffffff', 1, 0.6);
  windMat.disableLighting = true;
  const streaks = Array.from({ length: 26 }, (_, k) => {
    const m = CreateBox(`wind${k}`, { width: 0.06, height: 0.03, depth: 1 }, scene);
    m.material = windMat;
    m.isPickable = false;
    m.setEnabled(false);
    return { m, x: (Math.random() - 0.5) * 22, z: (Math.random() - 0.5) * 22, speed: 9 + Math.random() * 7, len: 0.9 + Math.random() * 1.6, y: 0.4 + Math.random() * 1.8 };
  });

  // The sweeping bars: striped rollers.
  const bars = [0, 1].map(() => {
    const m = striped(scene, SWEEP_REACH - SWEEP_HUB, SWEEP_HALF_WIDTH * 2);
    m.setEnabled(false);
    shadows.addShadowCaster(m);
    return m;
  });
  // The still spot in the middle, where the bars do not reach.
  const hub = CreateCylinder('hub', { diameter: SWEEP_HUB * 2 - 0.5, height: 0.05, tessellation: 40 }, scene);
  hub.material = matte(scene, 'hubMat', '#8f74d6', 0.1);
  hub.position.y = 0.01;
  hub.isPickable = false;
  hub.receiveShadows = true;

  // Compile what only shows up mid-round now, so the first power-up does not hitch a frame.
  const warm = CreateBox('warm', { size: 0.01 }, scene);
  warm.position.y = -100;
  for (const m of scene.materials) void m.forceCompilationAsync(warm).catch(() => {});

  let built = -1;
  let flyIn = 1;
  /** A knock of the camera, 1 fading to 0. */
  let knock = 0;
  const CRUMB = new Color3();

  const onEvent = (game: Playable, e: RoundEvent) => {
    const at = (id: string) => game.bodies.find((b) => b.id === id);
    if (e.t === 'shove') {
      beans.shoved(game, e.id, e.hit);
      if (e.hit.some((id) => at(id)?.mine) || (e.hit.length > 0 && at(e.id)?.mine)) knock = Math.max(knock, 0.45);
    } else if (e.t === 'dash') beans.dashed(game, e.id);
    else if (e.t === 'star') pickups.taken(e.x, e.z, 'star');
    else if (e.t === 'pickup') {
      const b = at(e.id);
      if (b) pickups.taken(b.x, b.z, e.kind);
    } else if (e.t === 'boom') bombView.boom(e.x, e.z);
    else if (e.t === 'goal') soccerView.goal(e.team);
    else if (e.t === 'kick') {
      const b = game.ball;
      if (b) fx.burst({ kind: 'puff', x: b.x, y: 0.25, z: b.z, count: 5, colors: [Color3.White()], speed: 2.8, up: 1.2, size: 0.36, life: 0.35, drag: 3 });
    }
  };
  const onBreak = (x: number, z: number, color: Color3) => {
    color.scaleToRef(0.92, CRUMB);
    const shade = CRUMB.clone();
    fx.burst({ kind: 'bit', x, y: -0.2, z, count: 5, colors: [color, shade], speed: 3.4, up: 4.2, size: 0.3, life: 0.8, gravity: 18 });
  };

  const render = (game: Playable, frameSec: number) => {
    if (built !== game.generation) {
      floor.build(game);
      beans.build(game);
      built = game.generation;
      if (game.screen === 'countdown') flyIn = 0;
    }
    const dt = Math.min(0.1, Math.max(0, frameSec));
    const now = performance.now() / 1000;
    for (const e of game.takeEvents()) {
      onEvent(game, e);
      if (hooks.onGameEvent) hooks.onGameEvent(e, 'id' in e && game.bodies.some((b) => b.mine && b.id === e.id));
    }
    light.update(dt);
    floor.update(game, now, dt, onBreak);
    pickups.update(game, now);
    beans.update(game, now, dt);

    // Wind: streaks slide along the blowing direction and start over at the upwind edge.
    const ev = game.event;
    const wind = ev.kind === EVENT_WIND ? WIND_DIRS[ev.dir] : undefined;
    for (const s of streaks) {
      s.m.setEnabled(!!wind);
      if (!wind) continue;
      s.x += wind[0] * s.speed * dt;
      s.z += wind[1] * s.speed * dt;
      if (Math.abs(s.x) > 13 || Math.abs(s.z) > 13) {
        const side = Math.random() * 24 - 12;
        s.x = wind[0] !== 0 ? -wind[0] * 12.5 + (wind[1] !== 0 ? side * Math.abs(wind[1]) : 0) : side;
        s.z = wind[1] !== 0 ? -wind[1] * 12.5 + (wind[0] !== 0 ? side * Math.abs(wind[0]) : 0) : side;
      }
      s.m.position.set(s.x, s.y, s.z);
      s.m.rotation.y = Math.atan2(wind[0], wind[1]);
      s.m.scaling.z = s.len;
    }
    const sweeping = game.game === 'sweep' && game.tiles.length > 0;
    hub.setEnabled(sweeping);
    const at = sweeping ? sweepBars(Math.max(0, game.roundTick)) : null;
    bars.forEach((m, k) => {
      m.setEnabled(!!at);
      if (!at) return;
      m.position.set((at[k].x0 + at[k].x1) / 2, SWEEP_HALF_WIDTH, (at[k].z0 + at[k].z1) / 2);
      m.rotation.y = at[k].angle;
    });

    // The camera: flies in at the start, trembles in a quake, jumps at a blast or a hard shove.
    flyIn = Math.min(1, flyIn + dt / FLY_IN);
    const f = 1 - Math.pow(1 - flyIn, 3);
    Vector3.LerpToRef(camFrom, camBase, f, camera.position);
    camera.setTarget(Vector3.ZeroReadOnly);
    bombView.render(game, now, dt);
    soccerView.render(game, dt);
    knock = Math.max(0, knock - dt / 0.28);
    const shake = (ev.kind === EVENT_QUAKE ? 0.07 : 0) + 0.22 * bombView.shake + 0.16 * knock * knock;
    if (shake > 0) camera.position.addInPlaceFromFloats(Math.sin(now * 71) * shake, Math.sin(now * 59) * shake, 0);
    fx.update(dt);
  };

  return {
    scene,
    render,
    project: createProjector(scene, camera),
    get onGameEvent() {
      return hooks.onGameEvent;
    },
    set onGameEvent(f) {
      hooks.onGameEvent = f;
    },
    dispose() {
      scene.dispose();
    },
  };
}
