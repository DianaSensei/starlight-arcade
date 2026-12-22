import { hintBar } from './hints';
import { h } from './dom';

/** Esc: keep playing or leave. */
export class PauseMenu {
  readonly el = h('div', { cls: 'screen pause' });
  private open = false;

  constructor(onLeave: () => void, leaveLabel: () => string) {
    const card = h('div', { cls: 'panel pause__card' });
    this.el.append(card);
    this.el.style.display = 'none';
    this.fill = () => {
      card.replaceChildren(
        h('div', { cls: 'pause__title', text: 'Tạm dừng' }),
        h('div', { cls: 'pause__sub', text: 'Trận vẫn tiếp tục trong lúc bạn xem menu.' }),
        h('button', { cls: 'btn btn--go', text: 'Tiếp tục', onclick: () => this.toggle(false) }),
        h('button', { cls: 'btn btn--ghost', text: leaveLabel(), onclick: onLeave }),
        hintBar([['↑↓', 'Chọn'], ['Enter', 'Xác nhận'], ['Esc', 'Tiếp tục']]),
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
