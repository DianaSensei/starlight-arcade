import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { BOMB_BLAST_RADIUS, GRAVITY, TICK_HZ } from '@starlight/party-sim';
import type { Playable } from './playable';
import type { Fx } from './scene/fx';
import { matte } from './scene/shapes';

/** Height of the bomb over the feet of whoever holds it, m. */
const CARRY_Y = 1.85;
/** Seconds a passed bomb takes to fly over. */
const FLIGHT = 0.18;
const BLAST_TIME = 0.55;

export interface BombView {
  render(game: Playable, now: number, dt: number): void;
  /** It went off at (x, z). */
  boom(x: number, z: number): void;
  /** How hard the picture should shake now, 0..1. */
  readonly shake: number;
}

/** How fast the bomb blinks with `sec` seconds left, blinks a second: slow at first, frantic at the end. */
export const blinkRate = (sec: number): number => (sec > 5 ? 1.2 : sec > 2.5 ? 2.5 : sec > 1 ? 5 : 9);

/** The bomb of the bomb game: on its holder's head, blinking faster as the fuse burns down, and its explosion. Made once per scene. */
export function createBombView(scene: Scene, shadows: ShadowGenerator, fx: Fx): BombView {
  const flat = (name: string, c: Color3, glow = 0, alpha = 1) => matte(scene, name, c, glow, alpha);
  const shell = flat('bombShell', new Color3(0.13, 0.13, 0.18));
  const brass = flat('bombCap', new Color3(0.75, 0.6, 0.3), 0.15);
  const sparkMat = flat('bombSpark', new Color3(1, 0.8, 0.25), 1);
  const ringMat = flat('bombRing', new Color3(1, 0.22, 0.12), 0.9, 0.75);
  const fireMat = flat('bombFire', new Color3(1, 0.6, 0.15), 1, 0.9);
  const waveMat = flat('bombWave', new Color3(1, 0.9, 0.6), 1, 0.8);
  const embers = ['#ff7a3c', '#ffc23c', '#3a3350', '#fff0c0'].map((h) => Color3.FromHexString(h));
  const smoke = ['#ffffff', '#d9dbe8', '#ffd9b0'].map((h) => Color3.FromHexString(h));

  const root = new TransformNode('bomb', scene);
  const ball = CreateSphere('bombBall', { diameter: 0.85, segments: 18 }, scene);
  ball.parent = root;
  ball.material = shell;
  shadows.addShadowCaster(ball);
  const cap = CreateCylinder('bombCapM', { height: 0.16, diameter: 0.28, tessellation: 12 }, scene);
  cap.parent = root;
  cap.position.y = 0.45;
  cap.material = brass;
  const spark = CreateSphere('bombSparkM', { diameter: 0.2, segments: 6 }, scene);
  spark.parent = root;
  spark.position.y = 0.62;
  spark.material = sparkMat;
  const ring = CreateTorus('bombRingM', { diameter: 1.7, thickness: 0.12, tessellation: 32 }, scene);
  ring.material = ringMat;

  const fire = CreateSphere('bombFireM', { diameter: 2, segments: 14 }, scene);
  fire.material = fireMat;
  const wave = CreateTorus('bombWaveM', { diameter: 2, thickness: 0.16, tessellation: 40 }, scene);
  wave.material = waveMat;
  for (const m of [root, ring, fire, wave]) m.setEnabled(false);
  for (const m of [ball, cap, spark, ring, fire, wave]) m.isPickable = false;

  let holder = '';
  let flight = 1;
  const from = Vector3.Zero();
  let blink = 0;
  let blast = BLAST_TIME;

  return {
    get shake() {
      return blast < BLAST_TIME ? 1 - blast / BLAST_TIME : 0;
    },
    boom(x, z) {
      blast = 0;
      fire.position.set(x, 0.6, z);
      wave.position.set(x, 0.15, z);
      fx.burst({ kind: 'bit', x, y: 0.4, z, count: 34, colors: embers, speed: 9, up: 11, size: 0.34, life: 1.1, gravity: GRAVITY });
      fx.burst({ kind: 'puff', x, y: 0.5, z, count: 22, colors: smoke, speed: 7, up: 5, size: 0.95, life: 0.9, drag: 2.6 });
    },
    render(game, now, dt) {
      const b = game.bodies.find((o) => o.carry && o.alive);
      const sec = game.bombLeft / TICK_HZ;
      root.setEnabled(!!b);
      ring.setEnabled(!!b && b.grounded);
      if (b) {
        if (b.id !== holder) {
          from.copyFrom(root.position);
          flight = holder ? 0 : 1;
          holder = b.id;
        }
        flight = Math.min(1, flight + dt / FLIGHT);
        const y = b.y + CARRY_Y + Math.sin(now * 7) * 0.04;
        root.position.set(from.x + (b.x - from.x) * flight, from.y + (y - from.y) * flight + Math.sin(flight * Math.PI) * 0.7, from.z + (b.z - from.z) * flight);
        blink += dt * blinkRate(sec) * Math.PI * 2;
        const hot = 0.5 + 0.5 * Math.sin(blink);
        shell.emissiveColor.set(0.85 * hot, 0.1 * hot, 0.05 * hot);
        root.scaling.setAll(1 + 0.12 * hot + (sec < 2.5 ? 0.12 : 0));
        spark.scaling.setAll(0.8 + 0.5 * Math.abs(Math.sin(now * 23)));
        ring.position.set(b.x, 0.06, b.z);
        ring.scaling.setAll(1 + 0.12 * hot);
      } else holder = '';

      const on = blast < BLAST_TIME;
      if (on) blast += dt;
      const p = Math.min(1, blast / BLAST_TIME);
      fire.setEnabled(on);
      wave.setEnabled(on);
      if (on) {
        const swell = 1 - Math.pow(1 - p, 3);
        fire.scaling.setAll(0.3 + swell * 1.7);
        fireMat.alpha = 0.95 * (1 - p);
        // The shock ring ends where the push ends.
        wave.scaling.set(0.3 + swell * BOMB_BLAST_RADIUS, 1, 0.3 + swell * BOMB_BLAST_RADIUS);
        waveMat.alpha = 0.85 * (1 - p);
      }
    },
  };
}
