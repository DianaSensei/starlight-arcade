import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import type { GameId } from '@starlight/party-sim';
import { createDiorama, type Diorama } from './diorama';
import { GAMES } from './games';
import { BEAN_HEX } from './palette';
import { type Bean, blink, createBeanKit, poseArms } from './scene/bean';
import { createFx } from './scene/fx';
import { createIsland } from './scene/island';
import { matte } from './scene/shapes';
import { createGameSign, createNameTag } from './scene/sign';
import { createDaylight, hash } from './scene/sky';
import type { Stage } from './stage3d';

const ISLAND_R = 17;
const PORTAL_R = 12.4;
const NEAR = 5.2;
const ENTER = 1.7;
const WALK = 9;
/** Size of the beans here: about 2 m tall. */
const BEAN = 1.6;
const START = new Vector3(0, 0, -6);

export interface Plaza extends Stage {
  /** The bean stands near a portal (its game gets the focus). */
  onNear: (game: GameId) => void;
  /** The bean walked into a portal. */
  onEnter: (game: GameId) => void;
  /** How many open rooms each game has: one ball each, circling over its portal. */
  setRooms(counts: Partial<Record<GameId, number>>): void;
}

interface Portal {
  id: GameId;
  pos: Vector3;
  front: Vector3;
  ring: Mesh;
  veil: Mesh;
  /** 0..1, how much it is the one in focus. */
  lit: number;
  mini: Diorama;
  orbs: Mesh[];
  rooms: number;
}

interface Walker {
  bean: Bean;
  hop: number;
  tx: number;
  tz: number;
  slot: number;
  n: number;
}

export interface PlazaOptions {
  /** The player's bean colour (index) and name. */
  color: number;
  name: string;
  /** Names of people played with before: they stroll about the island. */
  others: readonly string[];
}

/** Turns `from` toward `to` (rad) by the share `k`, the short way round. */
const turn = (from: number, to: number, k: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, k);

/**
 * A little floating island for the home screen: portals, one per game, and a bean you walk between them (WASD, or choosing
 * a game on the menu makes it walk to that portal). Walk into a portal to start.
 */
export function createPlaza(engine: AbstractEngine, opts: PlazaOptions): Plaza {
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const cam = new ArcRotateCamera('plazaCam', -Math.PI / 2, 0.98, 31, Vector3.Zero(), scene);
  cam.fov = 0.8;
  cam.minZ = 1;
  cam.maxZ = 260;
  cam.targetScreenOffset = new Vector2(4.6, 1.2);
  const light = createDaylight(scene, { count: 18, x: 70, y: [-26, -9], z: [-6, 62], size: [1.8, 4] });
  const shadows = new ShadowGenerator(2048, light.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.darkness = 0.35;
  const kit = createBeanKit(scene);
  const fx = createFx(scene, 1);

  const spot = (k: number, r: number): Vector3 => {
    const a = (k - (GAMES.length - 1) / 2) * 0.62;
    return new Vector3(Math.sin(a) * r, 0, Math.cos(a) * r);
  };
  const island = createIsland(scene, shadows, { radius: ISLAND_R, gates: GAMES.map((_, k) => spot(k, PORTAL_R)), fountain: new Vector3(0, 0, 3.5) });

  const portals: Portal[] = GAMES.map((def, k) => {
    const tint = Color3.FromHexString(def.accent);
    const pos = spot(k, PORTAL_R);
    const node = new TransformNode(`portal${k}`, scene);
    node.position.copyFrom(pos);
    node.rotation.y = Math.atan2(pos.x, pos.z) + Math.PI;
    const step = CreateCylinder(`step${k}`, { diameterTop: 5.4, diameterBottom: 6, height: 0.5, tessellation: 36 }, scene);
    step.parent = node;
    step.position.y = 0.25;
    step.material = matte(scene, `stepM${k}`, Color3.Lerp(tint, Color3.White(), 0.55), 0.06);
    step.receiveShadows = true;
    const ring = CreateTorus(`ring${k}`, { diameter: 6.2, thickness: 0.85, tessellation: 44 }, scene);
    ring.parent = node;
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 3.6;
    ring.material = matte(scene, `ringM${k}`, tint, 0.1);
    shadows.addShadowCaster(ring);
    const veil = CreateDisc(`veil${k}`, { radius: 2.8, tessellation: 40 }, scene);
    veil.parent = node;
    veil.position.set(0, 3.6, -0.1);
    const vm = matte(scene, `veilM${k}`, Color3.Lerp(tint, Color3.White(), 0.72), 0.5, 0.5);
    vm.backFaceCulling = false;
    veil.material = vm;
    // The arena of the game floats in the ring: it grows and turns faster when the portal is the one in focus.
    const mini = createDiorama(scene, kit, def.id, { grid: 5, cell: 0.62, beans: 3 });
    mini.node.parent = node;
    const sign = createGameSign(scene, def.name, def.icon, def.accent);
    sign.parent = node;
    sign.position.y = 7.9;
    // One ball per open room, circling over the ring.
    const orbM = matte(scene, `orbM${k}`, '#ffc42e', 0.35);
    const orbs = Array.from({ length: 6 }, (_, q) => {
      const o = CreateSphere(`orb${k}${q}`, { diameter: 0.6, segments: 10 }, scene);
      o.parent = node;
      o.material = orbM;
      o.setEnabled(false);
      return o;
    });
    return { id: def.id, pos, front: spot(k, PORTAL_R - 3.4), ring, veil, lit: 0, mini, orbs, rooms: 0 };
  });

  const makeBean = (color: number, name: string, mine: boolean): Bean => {
    const b = kit.make(BEAN_HEX[color % BEAN_HEX.length]);
    b.root.scaling.setAll(mine ? BEAN : BEAN * 0.92);
    for (const m of [b.body, ...b.arms]) shadows.addShadowCaster(m);
    if (name) {
      const tag = createNameTag(scene, name, mine);
      tag.parent = b.root;
      tag.scaling.setAll(1 / BEAN);
      tag.position.y = 1.85;
    }
    return b;
  };
  const player = makeBean(Math.max(0, opts.color), opts.name, true);
  player.root.position.copyFrom(START);

  // Other beans wander about: the island is not empty.
  const names = opts.others.slice(0, 4);
  const walkers: Walker[] = [1, 3, 4, 6].slice(0, Math.max(names.length, 2)).map((c, n) => {
    const bean = makeBean(c, names[n] ?? '', false);
    bean.root.position.set(Math.cos(n * 1.9) * 8, 0, -2 + Math.sin(n * 1.9) * 5);
    return { bean, hop: n * 2, tx: bean.root.position.x, tz: bean.root.position.z, slot: -1, n };
  });

  const keys = new Set<string>();
  const kd = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) keys.add(e.code);
    if (e.code === 'KeyE' && !e.repeat && flip === 0) flip = 0.001;
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.code);
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);

  const DUST = [Color3.White(), Color3.FromHexString('#f1e2c4')];
  let focus: GameId | null = null;
  let near: GameId | null = null;
  let target: Vector3 | null = null;
  let clock = 0;
  let facing = Math.PI;
  let hop = 0;
  let idle = 0;
  let dustAt = 0;
  /** Seconds into walking through a portal, or -1. */
  let entering = -1;
  let entered: GameId | null = null;
  /** 0..1 through a happy flip (0: not flipping). */
  let flip = 0;

  const movePlayer = (dt: number): boolean => {
    const at = player.root.position;
    const kx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const kz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    let vx = 0;
    let vz = 0;
    if (entering < 0 && (kx || kz)) {
      const l = Math.hypot(kx, kz);
      vx = (kx / l) * WALK;
      vz = (kz / l) * WALK;
      target = null;
    } else if (entering < 0 && target) {
      const dx = target.x - at.x;
      const dz = target.z - at.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) target = null;
      else {
        const v = Math.min(WALK, d * 4 + 2);
        vx = (dx / d) * v;
        vz = (dz / d) * v;
      }
    }
    const moving = vx !== 0 || vz !== 0;
    if (moving) {
      at.x += vx * dt;
      at.z += vz * dt;
      const r = Math.hypot(at.x, at.z);
      if (r > ISLAND_R - 2) {
        at.x *= (ISLAND_R - 2) / r;
        at.z *= (ISLAND_R - 2) / r;
      }
      facing = Math.atan2(vx, vz);
      hop += dt * 12;
      if (clock > dustAt) {
        dustAt = clock + 0.12;
        fx.burst({ kind: 'puff', x: at.x - Math.sin(facing) * 0.6, y: 0.25, z: at.z - Math.cos(facing) * 0.6, count: 2, colors: DUST, speed: 1.2, up: 1.4, size: 0.5, life: 0.5, drag: 2 });
      }
    }
    // Standing about, it turns to whoever is watching.
    idle = moving ? 0 : idle + dt;
    if (idle > 0.7 && entering < 0) facing = Math.PI;
    const beat = Math.abs(Math.sin(hop));
    if (entering < 0) at.y = moving ? beat * 0.7 : at.y * 0.8;
    player.root.rotation.y = turn(player.root.rotation.y, facing, dt * 14);
    poseArms(player, moving ? 'run' : flip > 0 ? 'cheer' : 'rest', moving ? hop : clock, Math.min(1, dt * 14));
    blink(player, clock, 1);
    return !!(kx || kz);
  };

  const plaza: Plaza = {
    onNear: () => {},
    onEnter: () => {},
    setRooms(counts) {
      for (const p of portals) p.rooms = Math.min(6, counts[p.id] ?? 0);
    },
    select(game) {
      focus = game;
      if (game === null || game === near) return;
      target = portals.find((p) => p.id === game)?.front.clone() ?? null;
    },
    render(frameSec) {
      const dt = Math.min(frameSec, 0.05);
      clock += dt;
      light.update(dt);
      island.update(clock);
      const walking = movePlayer(dt);
      const at = player.root.position;
      // E: a happy flip.
      if (flip > 0) {
        flip = Math.min(1, flip + dt * 1.6);
        at.y += Math.sin(flip * Math.PI) * 2.2;
        player.body.rotation.x = flip * Math.PI * 2;
        if (flip >= 1) flip = player.body.rotation.x = 0;
      }
      for (const w of walkers) {
        // A new spot every few seconds, from a fixed pattern.
        const slot = Math.floor(clock / (3 + w.n) + w.n * 5);
        if (slot !== w.slot) {
          w.slot = slot;
          const a = hash(slot * 7 + w.n) * Math.PI * 2;
          const r = 3 + hash(slot * 3 + w.n) * 9;
          w.tx = Math.cos(a) * r;
          w.tz = Math.sin(a) * r - 2;
        }
        const p = w.bean.root.position;
        const dx = w.tx - p.x;
        const dz = w.tz - p.z;
        const d = Math.hypot(dx, dz);
        const go = d > 0.4;
        if (go) {
          p.x += (dx / d) * 4.5 * dt;
          p.z += (dz / d) * 4.5 * dt;
          w.bean.root.rotation.y = turn(w.bean.root.rotation.y, Math.atan2(dx, dz), dt * 10);
          w.hop += dt * 10;
        }
        p.y = go ? Math.abs(Math.sin(w.hop)) * 0.5 : 0;
        poseArms(w.bean, go ? 'run' : 'rest', go ? w.hop : clock + w.n, Math.min(1, dt * 12));
        blink(w.bean, clock, w.n + 2);
      }
      // Walking into a portal: the bean spins up into it.
      if (entering >= 0) {
        const was = entering;
        entering += dt;
        const q = Math.min(1, entering / 0.5);
        at.y = q * 3.2;
        player.root.scaling.setAll(BEAN * (1 - q * 0.9));
        player.root.rotation.y += dt * 18;
        if (was < 0.45 && entering >= 0.45 && entered) plaza.onEnter(entered);
        if (entering > 1.8) {
          // Still here: starting was refused (no name yet, no server). Back to the square.
          entering = -1;
          at.copyFrom(START);
          target = null;
        }
      } else if (player.root.scaling.x < BEAN) player.root.scaling.setAll(Math.min(BEAN, player.root.scaling.x + dt * 5));
      // Which portal is the bean near, and did it walk in?
      let best = portals[0];
      let bd = Infinity;
      for (const p of portals) {
        const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (bd < NEAR && best.id !== near) {
        near = best.id;
        if (walking) plaza.onNear(best.id);
      } else if (bd >= NEAR + 1) near = null;
      if (bd < ENTER && walking && entering < 0) {
        entering = 0;
        entered = best.id;
      }
      for (const p of portals) {
        const on = p.id === (near ?? focus) ? 1 : 0;
        p.lit += (on - p.lit) * Math.min(1, dt * 6);
        p.ring.scaling.setAll(1 + p.lit * 0.1 + Math.sin(clock * 3) * 0.012);
        p.veil.material!.alpha = 0.4 + p.lit * 0.35;
        p.orbs.forEach((o, q) => {
          o.setEnabled(q < p.rooms);
          const a = clock * 1.3 + (q / Math.max(1, p.rooms)) * Math.PI * 2;
          o.position.set(Math.cos(a) * 3.9, 6.6 + Math.sin(a * 2) * 0.3, Math.sin(a) * 0.9);
        });
        p.mini.node.scaling.setAll(0.85 + p.lit * 0.6);
        p.mini.node.rotation.y += dt * (0.4 + p.lit * 1.2);
        p.mini.node.position.y = 3.4 + Math.sin(clock * 1.6 + p.pos.x) * 0.15;
        p.mini.tick(clock);
      }
      // The camera follows the bean, and leans a little toward the portal in focus.
      const fp = portals.find((q) => q.id === (near ?? focus));
      const t = cam.target;
      t.x += (at.x * 0.72 + (fp ? fp.pos.x * 0.22 : 0) - t.x) * Math.min(1, dt * 3);
      t.z += (at.z * 0.6 + 5 - t.z) * Math.min(1, dt * 3);
      t.y = 2.2;
      cam.alpha = -Math.PI / 2 + at.x * 0.01;
      fx.update(dt);
      scene.render();
    },
    dispose() {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      scene.dispose();
    },
  };
  return plaza;
}
