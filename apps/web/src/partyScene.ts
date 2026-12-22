import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { BEAN_HEX, beanHex, TEAM_HEX, TEAM_NAME } from './palette';
import { addBand, type Bean, BEAN_H, blink, createBeanKit, poseArms } from './scene/bean';
import { createFx } from './scene/fx';
import { createProjector, type Projector } from './scene/project';
import { createCrown, createSlab, matte, tintVertices } from './scene/shapes';
import { createPlaceNumber } from './scene/sign';
import { createDaylight, hash } from './scene/sky';
import type { Quality } from './store';

/** Somebody in the room, standing on the stage. */
export interface Seat {
  id: string;
  color: number;
  ready: boolean;
  away: boolean;
  mine: boolean;
}

/** Somebody on the podium. */
export interface Finisher {
  id: string;
  color: number;
  team: number;
  place: number;
}

/** Where to hang the words about somebody: over the head and under the feet, in the world. */
export interface Spot {
  id: string;
  x: number;
  z: number;
  top: number;
  feet: number;
}

/** The two moments outside a round, in one place: the room waiting, and the prize giving. */
export interface PartyScene {
  scene: Scene;
  project: Projector;
  readonly spots: readonly Spot[];
  /** Draws the room. An empty place is marked while `inviting`. */
  room(seats: readonly Seat[], inviting: boolean, frameSec: number): void;
  /** Draws the podium. `key` changes for every round. */
  podium(key: string, finishers: readonly Finisher[], frameSec: number): void;
  dispose(): void;
}

/** The id of the spot where the next person would stand. */
export const EMPTY_SEAT = '+';

const SIZE = 1.35;
const HEAD = BEAN_H * SIZE;
const PLACE_HEX = ['#ffc42e', '#c9d3ea', '#e79f62'];
const PLACE_HEIGHT = [2.3, 1.6, 1];
const CONFETTI = BEAN_HEX.map((h) => Color3.FromHexString(h));

interface Actor {
  bean: Bean;
  id: string;
  /** Where it goes, and where it is. */
  x: number;
  z: number;
  /** Seconds since it came, and since it last cheered. */
  age: number;
  joy: number;
  ready: boolean;
}

/** Places on the stage for `n` people: a shallow arc, everybody the same way apart. */
const seatAt = (k: number, n: number): [number, number] => {
  const gap = n > 6 ? 1.75 : 2.05;
  const x = (k - (n - 1) / 2) * gap;
  return [x, x * x * 0.035];
};

/** This player stands in the middle, the others around them in the order they came. */
export function lineUp<T extends { mine: boolean }>(people: readonly T[]): T[] {
  const out = people.filter((p) => p.mine);
  people.filter((p) => !p.mine).forEach((p, k) => (k % 2 ? out.unshift(p) : out.push(p)));
  return out;
}

export function createPartyScene(engine: AbstractEngine, quality: Quality = 'normal'): PartyScene {
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const camera = new FreeCamera('partyCam', new Vector3(0, 4, -17), scene);
  camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
  camera.fov = 0.86;
  camera.minZ = 1;
  camera.maxZ = 250;
  const light = createDaylight(scene, { count: 16, x: 60, y: [-6, 17], z: [32, 66], size: [1.8, 3.6] });
  const shadows = new ShadowGenerator(quality === 'high' ? 2048 : 1024, light.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.darkness = 0.35;
  const kit = createBeanKit(scene);
  const fx = createFx(scene, quality === 'low' ? 0.5 : 1);
  const spots: Spot[] = [];

  // The stage of the room: a round floor in rings, on a rim.
  const stage = new TransformNode('stage', scene);
  const disc = (d: number, h: number, y: number, c: string) => {
    const m = CreateCylinder('disc', { diameter: d, height: h, tessellation: 72 }, scene);
    m.position.y = y - h / 2;
    return tintVertices(m, c);
  };
  const floor = Mesh.MergeMeshes([disc(21, 1, -0.06, '#6fbfaa'), disc(20.4, 0.1, 0, '#a2e0cf'), disc(16.6, 0.1, 0.02, '#8fd8c4'), disc(12.4, 0.1, 0.04, '#b5e9da')], true)!;
  floor.scaling.z = 0.52;
  floor.position.z = 1.2;
  floor.parent = stage;
  floor.material = matte(scene, 'stageMat', '#ffffff', 0.05);
  floor.receiveShadows = true;
  const vacant = CreateTorus('vacant', { diameter: 1.3, thickness: 0.09, tessellation: 40 }, scene);
  vacant.parent = stage;
  vacant.material = matte(scene, 'vacantMat', '#ffffff', 0.6);
  const crown = createCrown('hostCrown', scene, 0.27);
  const crownMat = matte(scene, 'hostCrownMat', '#ffc42e', 0.3);
  crownMat.backFaceCulling = false;
  crown.material = crownMat;
  crown.setEnabled(false);

  const makeBean = (color: number, team = -1): Bean => {
    const own = Color3.FromHexString(beanHex(color));
    const b = kit.make(team >= 0 ? Color3.FromHexString(TEAM_HEX[team]) : own);
    if (team >= 0) addBand(scene, b, own);
    b.root.scaling.setAll(SIZE);
    // They look at the camera.
    b.root.rotation.y = Math.PI;
    for (const m of [b.body, ...b.arms]) shadows.addShadowCaster(m);
    return b;
  };
  const drop = (b: Bean) => {
    for (const m of [b.body, ...b.arms]) shadows.removeShadowCaster(m);
    b.dispose();
  };

  let clock = 0;
  const actors = new Map<string, Actor>();
  /** The blocks of the podium and who stands on them, for the round `podiumKey`. */
  let podiumKey = '';
  let blocks: { node: TransformNode; mat: Mesh[]; height: number; delay: number; who: { bean: Bean; id: string; x: number }[]; first: boolean; age: number; x: number }[] = [];
  let mode: 'room' | 'podium' | null = null;

  const clearRoom = () => {
    for (const a of actors.values()) drop(a.bean);
    actors.clear();
  };
  const clearPodium = () => {
    crown.parent = null;
    crown.setEnabled(false);
    for (const b of blocks) {
      for (const w of b.who) drop(w.bean);
      for (const m of b.mat) shadows.removeShadowCaster(m);
      b.node.dispose(false, true);
    }
    blocks = [];
    podiumKey = '';
  };
  const enter = (m: 'room' | 'podium') => {
    if (mode === m) return;
    mode = m;
    if (m === 'room') clearPodium();
    else clearRoom();
    stage.setEnabled(m === 'room');
  };

  /** The camera keeps the same width of the scene in view; `lift` raises what it looks at toward the top of the page. */
  const aim = (x: number, y: number, dist: number, high: number, lift: number) => {
    const wide = Math.max(1, 1.62 / Math.max(0.6, engine.getAspectRatio(camera)));
    camera.position.set(x + Math.sin(clock * 0.21) * 0.25, high, -dist * wide);
    camera.setTarget(new Vector3(x, y - lift, 0));
  };

  const breathe = (b: Bean, seed: number) => {
    const s = 1 + Math.sin(clock * 2.3 + seed) * 0.014;
    b.body.scaling.set(2 - s, s, 2 - s);
  };

  return {
    scene,
    project: createProjector(scene, camera),
    get spots() {
      return spots;
    },
    room(seats, inviting, frameSec) {
      const dt = Math.min(0.05, Math.max(0, frameSec));
      clock += dt;
      enter('room');
      const people = lineUp(seats);
      const n = people.length + (inviting ? 1 : 0);
      spots.length = 0;
      for (const [id, a] of actors) {
        if (people.some((p) => p.id === id)) continue;
        fx.burst({ kind: 'puff', x: a.x, y: 0.8, z: a.z, count: 12, colors: [Color3.White()], speed: 2.4, up: 2.2, size: 0.6, life: 0.6, drag: 2 });
        drop(a.bean);
        actors.delete(id);
      }
      people.forEach((p, k) => {
        const [x, z] = seatAt(k, n);
        let a = actors.get(p.id);
        if (!a) {
          a = { bean: makeBean(p.color), id: p.id, x, z, age: 0, joy: 9, ready: p.ready };
          actors.set(p.id, a);
        }
        a.bean.setColor(CONFETTI[p.color % CONFETTI.length]);
        if (p.ready && !a.ready) {
          a.joy = 0;
          fx.burst({ kind: 'spark', x: a.x, y: 1.4, z: a.z - 0.4, count: 9, colors: [CONFETTI[2], Color3.White()], speed: 3, up: 4.5, size: 0.24, life: 0.7, gravity: 9 });
        }
        a.ready = p.ready;
        const was = a.age;
        a.age += dt;
        a.joy += dt;
        a.x += (x - a.x) * Math.min(1, dt * 7);
        a.z += (z - a.z) * Math.min(1, dt * 7);
        // New here: falls in from above.
        const land = 0.42;
        const fall = a.age < land ? (1 - (a.age / land) ** 2) * 7 : 0;
        if (was < land && a.age >= land) fx.burst({ kind: 'puff', x: a.x, y: 0.15, z: a.z, count: 9, colors: [Color3.White()], speed: 2.6, up: 0.9, size: 0.45, life: 0.5, drag: 3 });
        const hop = a.joy < 0.9 ? Math.abs(Math.sin((a.joy / 0.45) * Math.PI)) * 0.75 * (1 - a.joy / 1.2) : 0;
        const b = a.bean;
        b.root.position.set(a.x, fall + hop, a.z);
        b.root.rotation.y = Math.PI + a.x * 0.045;
        breathe(b, k);
        poseArms(b, fall > 0 ? 'fall' : p.ready && !p.away ? 'cheer' : 'rest', p.ready ? clock * 0.35 + k : clock + k, Math.min(1, dt * 9));
        // Away: nods off.
        b.body.rotation.z += ((p.away ? 0.24 : 0) - b.body.rotation.z) * Math.min(1, dt * 5);
        if (p.away) b.eyes.scaling.y = 0.12;
        else blink(b, clock, k + 1);
        spots.push({ id: p.id, x: a.x, z: a.z, top: HEAD + 0.22 + fall + hop, feet: -0.2 });
      });
      vacant.setEnabled(inviting);
      if (inviting) {
        const [x, z] = seatAt(n - 1, n);
        vacant.position.set(x, 0.07, z);
        vacant.scaling.setAll(1 + Math.sin(clock * 2.4) * 0.05);
        spots.push({ id: EMPTY_SEAT, x, z, top: 1.1, feet: -0.2 });
      }
      aim(0, 1, 16.5, 5.2, 1.9);
      light.update(dt);
      fx.update(dt);
      scene.render();
    },
    podium(key, finishers, frameSec) {
      const dt = Math.min(0.05, Math.max(0, frameSec));
      clock += dt;
      enter('podium');
      if (key !== podiumKey) {
        clearPodium();
        podiumKey = key;
        for (const s of stepsFor(finishers)) {
          const node = new TransformNode('step', scene);
          const slab = createSlab('stepSlab', scene, { width: s.width, depth: 2.2, height: 7, radius: 0.35, bevel: 0.12, side: 0.96 });
          slab.parent = node;
          slab.material = matte(scene, 'stepMat', s.color, 0.22);
          slab.receiveShadows = true;
          shadows.addShadowCaster(slab);
          const step = { node, mat: [slab], height: s.height, delay: s.delay, first: s.place === 1, age: 0, x: s.x, who: s.who.map((f, k) => ({ id: f.id, x: (k - (s.who.length - 1) / 2) * 1.35, bean: makeBean(f.color, f.team) })) };
          for (const w of step.who) w.bean.root.parent = node;
          const face = createPlaceNumber(scene, s.label);
          face.parent = node;
          face.position.set(0, -0.95, -1.12);
          blocks.push(step);
        }
        const winner = blocks.find((b) => b.first);
        // One winner wears the crown; a whole team shares the step instead.
        if (winner?.who.length === 1 && finishers.length > 1) {
          crown.parent = winner.who[0].bean.body;
          crown.position.set(0, BEAN_H / 2 + 0.02, 0);
          crown.setEnabled(true);
        }
      }
      spots.length = 0;
      for (const b of blocks) {
        const was = b.age;
        b.age += dt;
        const t = Math.max(0, Math.min(1, (b.age - b.delay) / 0.5));
        const up = 1 - Math.pow(1 - t, 3) * (1 - 2.2 * t * (1 - t));
        b.node.position.set(b.x, b.height * up - 5 * (1 - up), 0);
        const party = b.first && t >= 1 && finishers.length > 1;
        if (party && was < b.delay + 0.5) {
          for (const side of [-1, 1]) fx.burst({ kind: 'bit', x: b.x + side * 2.6, y: b.height, z: -0.5, count: 34, colors: CONFETTI, speed: 3.2, up: 12, size: 0.24, life: 2.4, gravity: 8, drag: 0.6, flat: true });
        }
        // Paper keeps raining for a while.
        if (party && b.age < b.delay + 9 && Math.floor(b.age * 9) !== Math.floor(was * 9)) {
          fx.burst({ kind: 'bit', x: b.x + (hash(Math.floor(b.age * 9)) - 0.5) * 11, y: 9, z: -1 + hash(Math.floor(b.age * 7)) * 3, count: 2, colors: CONFETTI, speed: 1.2, up: 0.4, size: 0.24, life: 3.4, gravity: 1.6, drag: 0.5, flat: true });
        }
        b.who.forEach((w, k) => {
          const root = w.bean.root;
          const hop = b.first && t >= 1 ? Math.abs(Math.sin(clock * 5.2 + k * 0.9)) * 0.42 : 0;
          root.position.set(w.x, hop, 0);
          root.rotation.y = Math.PI + (b.first ? Math.sin(clock * 1.4 + k) * 0.18 : 0);
          breathe(w.bean, k);
          poseArms(w.bean, t < 1 ? 'fall' : b.first ? 'cheer' : 'rest', clock + k, Math.min(1, dt * 10));
          blink(w.bean, clock, k + 2);
          spots.push({ id: w.id, x: b.x + w.x, z: 0, top: b.node.position.y + HEAD + hop + (b.first && b.who.length === 1 ? 0.75 : 0.22), feet: b.node.position.y - 0.5 });
        });
      }
      // The people stand on the left: the right of the page belongs to the ranking.
      aim(4.4, 2.5, 20, 4.4, 0);
      light.update(dt);
      fx.update(dt);
      scene.render();
    },
    dispose() {
      scene.dispose();
    },
  };
}

interface Step {
  x: number;
  width: number;
  height: number;
  color: string;
  place: number;
  /** Written on its front. */
  label: string;
  delay: number;
  who: readonly Finisher[];
}

/** The steps to build: one per person for the first three (equal places equally high), or one long one for a team. */
export function stepsFor(finishers: readonly Finisher[]): Step[] {
  const sorted = [...finishers].sort((a, b) => a.place - b.place);
  if (sorted.some((f) => f.team >= 0)) {
    const best = sorted.filter((f) => f.place === 1);
    const even = best.length === sorted.length;
    return [{ x: 0, width: Math.max(2.2, best.length * 1.35 + 0.8), height: even ? PLACE_HEIGHT[2] : PLACE_HEIGHT[1], color: even ? PLACE_HEX[1] : PLACE_HEX[0], place: 1, label: even ? 'Hoà' : TEAM_NAME[best[0].team] ?? '', delay: 0.2, who: best }];
  }
  const top = sorted.slice(0, 3);
  const X = [0, -2.45, 2.45];
  return top.map((f, k) => {
    const step = Math.min(2, f.place - 1);
    return { x: X[k], width: 2.3, height: PLACE_HEIGHT[step], color: PLACE_HEX[step], place: f.place, label: String(f.place), delay: 0.15 + (top.length - 1 - k) * 0.35, who: [f] };
  });
}
