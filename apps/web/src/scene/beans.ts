import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { POWER_SHIELD, POWER_SPEED, wrapAngle } from '@starlight/party-sim';
import { BEAN_HEX, TEAM_HEX } from '../palette';
import type { DrawBody, Playable } from '../playable';
import { addBand, type Bean, BEAN_H, blink, createBeanKit, poseArms } from './bean';
import type { Fx } from './fx';
import { createCrown, createPowerShape, matte } from './shapes';

export const BEAN_COLORS = BEAN_HEX.map((h) => Color3.FromHexString(h));
export const TEAM_COLORS = TEAM_HEX.map((h) => Color3.FromHexString(h));
/** Speed, shield, strong shove (index = POWER_* in party-sim). */
export const POWER_COLORS = ['#ffffff', '#ffd02e', '#4fa8ff', '#ff5a3c'].map((h) => Color3.FromHexString(h));
const DUST = [new Color3(1, 1, 1), new Color3(0.93, 0.96, 1)];
const SPARKS = ['#fff3b0', '#ffd23c', '#ffffff'].map((h) => Color3.FromHexString(h));

interface BeanView {
  bean: Bean;
  extras: Mesh[];
  bubble: Mesh;
  badges: Mesh[];
  phase: number;
  /** 1 right after a shove, a dash, a blow taken, a landing; each fades out. */
  shove: number;
  dash: number;
  hurt: number;
  land: number;
  /** Smoothed visual facing, rad. */
  facing: number;
  spin: number;
  dust: number;
  wasGrounded: boolean;
  gone: boolean;
}

export interface BeansView {
  build(game: Playable): void;
  update(game: Playable, now: number, dt: number): void;
  shoved(game: Playable, id: string, hit: readonly string[]): void;
  dashed(game: Playable, id: string): void;
}

/** Who is ahead in a game won by points: strictly ahead of everyone, and holding something. */
export function leaderOf(game: Playable): DrawBody | null {
  if (game.game !== 'stars' && game.game !== 'paint') return null;
  let best: DrawBody | null = null;
  let tie = false;
  for (const b of game.bodies) {
    if (!best || b.score > best.score) {
      best = b;
      tie = false;
    } else if (b.score === best.score) tie = true;
  }
  return best && !tie && best.score > 0 && best.alive ? best : null;
}

/** The beans of a round: how they run, shove, tumble, and what they wear. */
export function createBeans(scene: Scene, shadows: ShadowGenerator, fx: Fx): BeansView {
  const kit = createBeanKit(scene);
  const teamMats = TEAM_COLORS.map((c, k) => matte(scene, `teamMat${k}`, c, 0.4, 0.8));
  const bubbleMat = matte(scene, 'bubbleMat', POWER_COLORS[POWER_SHIELD], 0.5, 0.26);
  bubbleMat.backFaceCulling = false;
  const badgeMats = POWER_COLORS.map((c, k) => matte(scene, `badgeMat${k}`, c, 0.25));
  const ring = CreateTorus('youRing', { diameter: 1.5, thickness: 0.09, tessellation: 40 }, scene);
  ring.material = matte(scene, 'youRingMat', '#ffffff', 0.6, 0.9);
  ring.scaling.y = 0.4;
  ring.isPickable = false;
  const crown = createCrown('crown', scene, 0.27);
  const gold = matte(scene, 'crownMat', '#ffc21f', 0.3);
  gold.backFaceCulling = false;
  crown.material = gold;
  crown.isPickable = false;
  let views: BeanView[] = [];

  const clear = () => {
    crown.parent = null;
    for (const v of views) {
      shadows.removeShadowCaster(v.bean.body);
      for (const m of v.extras) m.dispose();
      v.bean.dispose();
    }
    views = [];
  };

  const indexOf = (game: Playable, id: string) => game.bodies.findIndex((b) => b.id === id);

  return {
    build(game) {
      clear();
      views = game.bodies.map((b, k) => {
        // In a team game the bean wears its team's colour and keeps its own as a headband.
        const own = BEAN_COLORS[b.color % BEAN_COLORS.length];
        const bean = kit.make(TEAM_COLORS[b.team] ?? own);
        shadows.addShadowCaster(bean.body);
        const extras: Mesh[] = [];
        const keep = <T extends Mesh>(m: T): T => {
          m.isPickable = false;
          extras.push(m);
          return m;
        };
        if (b.team >= 0) {
          keep(addBand(scene, bean, own));
          const spot = keep(CreateDisc(`team${k}`, { radius: 0.78, tessellation: 28 }, scene));
          spot.material = teamMats[b.team];
          spot.parent = bean.root;
          spot.position.y = 0.03;
          spot.rotation.x = Math.PI / 2;
        }
        const bubble = keep(CreateSphere(`bubble${k}`, { diameter: 1.85, segments: 14 }, scene));
        bubble.material = bubbleMat;
        bubble.parent = bean.root;
        bubble.position.y = 0.68;
        bubble.setEnabled(false);
        const badges = [1, 2, 3].map((kind) => {
          const m = keep(createPowerShape(`badge${k}${kind}`, scene, kind, 0.24));
          m.material = badgeMats[kind];
          m.setEnabled(false);
          return m;
        });
        return { bean, extras, bubble, badges, phase: k, shove: 0, dash: 0, hurt: 0, land: 0, facing: b.facing, spin: 0, dust: 0, wasGrounded: true, gone: false };
      });
    },

    shoved(game, id, hit) {
      const k = indexOf(game, id);
      const from = game.bodies[k];
      if (views[k]) views[k].shove = 1;
      if (!from) return;
      if (hit.length === 0) {
        fx.burst({ kind: 'puff', x: from.x + Math.sin(from.facing) * 0.9, y: 0.7, z: from.z + Math.cos(from.facing) * 0.9, count: 3, colors: DUST, speed: 2.5, up: 0.6, size: 0.26, life: 0.3, dir: from.facing, spread: 0.5 });
        return;
      }
      for (const other of hit) {
        const j = indexOf(game, other);
        const b = game.bodies[j];
        if (!b) continue;
        if (views[j]) views[j].hurt = 1;
        const x = (from.x + b.x) / 2;
        const z = (from.z + b.z) / 2;
        fx.ring(x, 0.75, z, SPARKS[0], 1.15, 0.3);
        fx.burst({ kind: 'spark', x, y: 0.85, z, count: 7, colors: SPARKS, speed: 6, up: 4, size: 0.42, life: 0.42, gravity: 10, drag: 2 });
        fx.burst({ kind: 'puff', x: b.x, y: 0.3, z: b.z, count: 4, colors: DUST, speed: 3, up: 1, size: 0.4, life: 0.45, drag: 3, dir: Math.atan2(b.x - from.x, b.z - from.z), spread: 0.9 });
      }
    },

    dashed(game, id) {
      const k = indexOf(game, id);
      const b = game.bodies[k];
      if (!b || !views[k]) return;
      views[k].dash = 1;
      fx.burst({ kind: 'puff', x: b.x, y: 0.3, z: b.z, count: 7, colors: DUST, speed: 4.5, up: 1.4, size: 0.46, life: 0.5, drag: 3, dir: b.facing + Math.PI, spread: 0.6 });
    },

    update(game, now, dt) {
      const lead = leaderOf(game);
      let ringOn = false;
      crown.setEnabled(false);
      game.bodies.forEach((b, k) => {
        const v = views[k];
        if (!v) return;
        const { root, body } = v.bean;
        root.position.set(b.x, b.y, b.z);
        // Ease the drawn facing so a sharp turn reads as a turn, not a snap.
        v.facing = wrapAngle(v.facing + wrapAngle(b.facing - v.facing) * Math.min(1, dt * 18));
        root.rotation.y = v.facing;

        const speed = Math.hypot(b.vx, b.vz);
        const run = b.grounded ? Math.min(1, speed / 3) : 0;
        v.phase += speed * dt * 1.7;
        v.shove = Math.max(0, v.shove - dt / 0.25);
        v.dash = Math.max(0, v.dash - dt / 0.35);
        v.hurt = Math.max(0, v.hurt - dt / 0.35);
        v.land = Math.max(0, v.land - dt / 0.22);
        const bob = Math.abs(Math.sin(v.phase)) * 0.09 * run;
        const squash = 0.2 * v.land + 0.26 * Math.sin(v.hurt * Math.PI);
        body.position.y = BEAN_H / 2 + bob - squash * 0.4;
        body.rotation.x = Math.min(speed, 7) * 0.045 + 0.22 * v.shove;
        body.scaling.set(1 - 0.1 * v.shove + squash * 0.5 + 0.04 * Math.sin(v.phase * 2) * run, 1 - 0.04 * run - squash, 1 + 0.18 * v.shove + 0.35 * v.dash + squash * 0.5);
        if (!b.grounded) {
          v.spin += dt * 5;
          body.rotation.z = Math.sin(v.spin) * 0.5;
          body.rotation.x = 0.4 + v.spin * 0.6;
        } else {
          v.spin = 0;
          body.rotation.z = Math.sin(v.phase) * 0.07 * run;
        }
        const pose = !b.grounded ? 'fall' : v.shove > 0.25 ? 'push' : b.carry ? 'cheer' : run > 0.15 ? 'run' : 'rest';
        poseArms(v.bean, pose, pose === 'run' ? v.phase * 2 : now + k, Math.min(1, dt * 22));
        blink(v.bean, now, k);

        // Dust at the heels, a thud on landing, and a puff where somebody went over the edge.
        if (b.grounded && !v.wasGrounded && b.alive) {
          v.land = 1;
          fx.burst({ kind: 'puff', x: b.x, y: 0.12, z: b.z, count: 5, colors: DUST, speed: 2.6, up: 0.7, size: 0.34, life: 0.4, drag: 3 });
        }
        v.wasGrounded = b.grounded;
        if (b.alive && b.grounded && speed > 4.2) {
          v.dust += dt;
          if (v.dust > 0.13) {
            v.dust = 0;
            fx.burst({ kind: 'puff', x: b.x - Math.sin(v.facing) * 0.35, y: 0.12, z: b.z - Math.cos(v.facing) * 0.35, count: 1, colors: b.power === POWER_SPEED ? [POWER_COLORS[POWER_SPEED]] : DUST, speed: 0.5, up: 1, size: 0.24, life: 0.4 });
          }
        }
        if (b.y > -0.4) v.gone = false;
        else if (!v.gone && b.y < -1.6) {
          v.gone = true;
          fx.ring(b.x, -0.9, b.z, DUST[0], 1.6, 0.5);
          fx.burst({ kind: 'puff', x: b.x, y: -1, z: b.z, count: 11, colors: [...DUST, v.bean.mat.diffuseColor], speed: 3.4, up: 4.4, size: 0.55, life: 0.7, drag: 2.2 });
        }

        // Out of the round is out of the picture: a fallen bean stops at the elimination depth, a blown-up one where it stood.
        const shown = b.alive && b.y > -14;
        root.setEnabled(shown);
        // The power held circles its bean, and blinks when it is about to run out.
        const ending = b.powerLeft < 45 && Math.sin(now * 22) < 0;
        v.bubble.setEnabled(shown && b.power === POWER_SHIELD && !ending);
        v.bubble.scaling.setAll(1 + Math.sin(now * 6) * 0.03);
        v.badges.forEach((m, n) => {
          const on = shown && b.power === n + 1 && !ending;
          m.setEnabled(on);
          if (!on) return;
          const a = now * 3.2 + k;
          m.position.set(b.x + Math.sin(a) * 0.86, b.y + 0.95 + Math.sin(now * 5) * 0.07, b.z + Math.cos(a) * 0.86);
          m.rotation.y = now * 3;
        });
        if (b.mine && shown && b.grounded) {
          ringOn = true;
          ring.position.set(b.x, b.y + 0.04, b.z);
        }
        if (lead === b && shown) {
          crown.setEnabled(true);
          crown.parent = body;
          crown.position.set(0, BEAN_H / 2 - 0.06, 0);
          crown.rotation.y = now * 0.8;
        }
      });
      ring.setEnabled(ringOn);
    },
  };
}
