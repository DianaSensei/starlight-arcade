import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { EVENT_GOLD } from '@starlight/party-sim';
import type { Playable } from '../playable';
import { POWER_COLORS } from './beans';
import type { Fx } from './fx';
import { createPowerShape, createStar, matte } from './shapes';

const GOLD = ['#ffd23c', '#fff0a8', '#ffb01f'].map((h) => Color3.FromHexString(h));

export interface PickupsView {
  update(game: Playable, now: number): void;
  /** Somebody took a star, or a power of this kind, at (x, z). */
  taken(x: number, z: number, kind: number | 'star'): void;
}

/** What lies on the floor to be picked up: stars, and the power-ups, each with its own shape. */
export function createPickups(scene: Scene, shadows: ShadowGenerator, fx: Fx): PickupsView {
  const starShape = createStar('starShape', scene, 0.52);
  const starMat = matte(scene, 'starMat', '#ffc928', 0.3);
  starShape.material = starMat;
  starShape.setEnabled(false);
  const powers = [1, 2, 3].map((kind) => {
    const m = createPowerShape(`power${kind}`, scene, kind, 0.46);
    m.material = matte(scene, `powerMat${kind}`, POWER_COLORS[kind], 0.25);
    m.setEnabled(false);
    return m;
  });
  const stars: Mesh[] = [];
  /** One of each kind per place, shown as needed. */
  const items: Mesh[][] = [];
  const copy = (from: Mesh, name: string): Mesh => {
    const m = from.clone(name);
    m.isPickable = false;
    shadows.addShadowCaster(m);
    return m;
  };

  return {
    update(game, now) {
      const gold = game.event.kind === EVENT_GOLD;
      starMat.emissiveColor.set(gold ? 0.75 : 0.3, gold ? 0.5 : 0.23, gold ? 0.05 : 0.04);
      while (stars.length < game.stars.length) stars.push(copy(starShape, `star${stars.length}`));
      stars.forEach((m, k) => {
        const s = game.stars[k];
        m.setEnabled(!!s);
        if (!s) return;
        m.position.set(s.x, 0.82 + Math.sin(now * 3 + k) * 0.12, s.z);
        // It swings instead of spinning, so the shape of a star faces the players all the time.
        m.rotation.set(0.62, Math.sin(now * 2 + k) * 0.75, 0);
        m.scaling.setAll((gold ? 1.4 : 1) * (1 + Math.sin(now * 5 + k) * 0.04));
      });
      while (items.length < game.items.length) items.push(powers.map((p, n) => copy(p, `item${items.length}${n}`)));
      items.forEach((set, k) => {
        const it = game.items[k];
        set.forEach((m, n) => {
          const on = !!it && it.kind === n + 1;
          m.setEnabled(on);
          if (!on) return;
          m.position.set(it.x, 0.85 + Math.sin(now * 3.2 + k) * 0.13, it.z);
          m.rotation.set(0.5, Math.sin(now * 1.8 + k) * 0.8, Math.sin(now * 2.3 + k) * 0.12);
        });
      });
    },
    taken(x, z, kind) {
      const colors = kind === 'star' ? GOLD : [POWER_COLORS[kind] ?? POWER_COLORS[0], GOLD[1]];
      fx.ring(x, 0.5, z, colors[0], 1.1, 0.35);
      fx.burst({ kind: 'spark', x, y: 0.8, z, count: kind === 'star' ? 6 : 10, colors, speed: 3.4, up: 5, size: 0.34, life: 0.55, gravity: 9, drag: 1.5 });
    },
  };
}
