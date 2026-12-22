import { beanHex } from '../../palette';
import { h } from '../dom';
import type { LauncherCtx } from './ctx';

/** A round avatar: the bean colour with the first letter of the name. */
export function avatar(name: string, color: number, size = 40): HTMLElement {
  const hex = color >= 0 ? beanHex(color) : '#b8c4de';
  return h('span', { cls: 'avatar', style: { width: `${size}px`, height: `${size}px`, background: hex, fontSize: `${Math.round(size * 0.45)}px` }, text: (name.trim()[0] ?? '?').toUpperCase() });
}

export function sectionTitle(text: string, extra?: HTMLElement): HTMLElement {
  return h('div', { cls: 'sect' }, h('h2', { cls: 'sect__title', text }), extra ?? null);
}

/** Typing in a field must not reach the game keys, but Esc and up/down still belong to the menu (close, move out of the field). */
export function keepTyping(e: KeyboardEvent): void {
  if (e.key !== 'Escape' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') e.stopPropagation();
}

/** Joining by code: a field and a button, used on the home page and on a game page. */
export function joinBox(ctx: LauncherCtx): HTMLElement {
  const input = h('input', { cls: 'input input--code', placeholder: 'MÃ PHÒNG', maxLength: 9 });
  const join = () => {
    const raw = input.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (raw.length < 3 || raw.length > 8) {
      ctx.toast('Mã phòng gồm 3 đến 8 chữ hoặc số.');
      return;
    }
    ctx.choose({ kind: 'join', code: raw });
  };
  input.addEventListener('keydown', (e) => {
    keepTyping(e);
    if (e.key === 'Enter') join();
  });
  return h('div', { cls: 'joinbox' }, h('div', { cls: 'row' }, input, h('button', { cls: 'btn btn--accent', text: 'Vào phòng', onclick: join })));
}
