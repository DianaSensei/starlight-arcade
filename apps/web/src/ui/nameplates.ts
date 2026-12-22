import type { DrawBody, Playable } from '../playable';
import type { Projector } from '../scene/project';
import { h } from './dom';

/** Height of the name over the feet, m; and over the bomb somebody carries. */
const ABOVE = 1.72;
const ABOVE_BOMB = 2.95;

interface Plate {
  el: HTMLElement;
  id: string;
  score: number;
  shown: boolean;
  x: number;
  y: number;
}

/** Tiles lost at once from which it is a fall, not a neighbour's brush. */
const PAINT_LOSS = 4;

/** A name over the head of every bean in the round, moved with it each frame; points won and lost pop up from it. */
export class Nameplates {
  readonly el = h('div', { cls: 'plates' });
  private plates: Plate[] = [];
  private key = '';
  private readonly at = { x: 0, y: 0 };

  private rebuild(bodies: readonly DrawBody[]): void {
    this.plates = bodies.map((b) => ({
      el: h('div', { cls: `plate${b.mine ? ' plate--me' : ''}${b.team >= 0 ? ` plate--t${b.team}` : ''}` }, h('span', { cls: 'plate__name', text: b.name })),
      id: b.id,
      score: b.score,
      shown: true,
      x: NaN,
      y: NaN,
    }));
    this.el.replaceChildren(...this.plates.map((p) => p.el));
  }

  /** `project`: where a point of the arena is on the page. */
  update(game: Playable, project: Projector): void {
    const bodies = game.bodies;
    const key = `${game.generation}|${bodies.map((b) => `${b.id}:${b.name}:${b.team}`).join()}`;
    if (key !== this.key) {
      this.key = key;
      this.rebuild(bodies);
    }
    // Tiles change hands many times a second: there only a fall, which costs half of them, is worth a number.
    const gains = game.game === 'stars' || game.game === 'soccer';
    const small = game.game === 'paint' ? PAINT_LOSS : 1;
    bodies.forEach((b, k) => {
      const p = this.plates[k];
      const shown = b.alive && b.y > -1.2;
      if (shown !== p.shown) {
        p.shown = shown;
        p.el.style.visibility = shown ? '' : 'hidden';
      }
      if (b.score !== p.score) {
        const d = b.score - p.score;
        p.score = b.score;
        if (d <= -small || (d > 0 && gains)) this.pop(p, d);
      }
      if (!shown) return;
      project(b.x, b.y + (b.carry ? ABOVE_BOMB : ABOVE), b.z, this.at);
      const x = Math.round(this.at.x * 2) / 2;
      const y = Math.round(this.at.y * 2) / 2;
      if (x === p.x && y === p.y) return;
      p.x = x;
      p.y = y;
      p.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
      // Nearer beans are lower on the screen: their names go on top.
      p.el.style.zIndex = String(Math.max(0, Math.round(y)));
    });
  }

  private pop(p: Plate, d: number): void {
    const e = h('span', { cls: `plate__pop${d < 0 ? ' plate__pop--bad' : ''}`, text: d > 0 ? `+${d}` : `−${-d}` });
    p.el.append(e);
    setTimeout(() => e.remove(), 900);
  }
}
