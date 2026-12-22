import { hintBar } from './hints';
import { h } from './dom';

/** Esc: keep playing or leave. */
export class PauseMenu {
  readonly el = h('div', { cls: 'screen pause' });
  private open = false;

  constructor(onLeave: () => void, leaveLabel: () => string) {
    const card = h('div', { cls: 'card pause__card' });
    this.el.append(card);
    this.el.style.display = 'none';
    this.fill = () => {
      card.replaceChildren(
        h('h1', { cls: 'big pause__title', text: 'Menu' }),
        h('p', { cls: 'soft', text: 'Ván đấu vẫn đang chạy.' }),
        h('button', { cls: 'btn btn--go btn--big', text: 'Chơi tiếp', onclick: () => this.toggle(false) }),
        h('button', { cls: 'btn', text: leaveLabel(), onclick: onLeave }),
        hintBar([['↑↓', 'Chọn'], ['Enter', 'Xác nhận'], ['Esc', 'Chơi tiếp']]),
      );
      card.querySelector<HTMLElement>('.btn--go')?.focus();
    };
  }

  private fill: () => void = () => {};

  get isOpen(): boolean {
    return this.open;
  }

  toggle(on = !this.open): void {
    this.open = on;
    if (on) this.fill();
    this.el.style.display = on ? '' : 'none';
  }
}
