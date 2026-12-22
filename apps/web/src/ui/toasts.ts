import { h } from './dom';

/** Short messages that fade out by themselves. */
export class Toasts {
  readonly el = h('div', { cls: 'toasts' });

  /** `lifeMs` is how long a message stays; at most 4 show at once. */
  show(text: string, lifeMs = 3500): void {
    const t = h('div', { cls: 'toast', text });
    this.el.append(t);
    while (this.el.children.length > 4) this.el.firstElementChild?.remove();
    setTimeout(() => t.remove(), lifeMs);
  }
}
