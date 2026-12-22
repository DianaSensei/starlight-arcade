import type { GameDef } from '../../games';
import { h, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import type { LauncherCtx } from './ctx';

/** The picture of a game: its icon on its colours. */
export function cover(def: GameDef, cls = '', ...more: Child[]): HTMLElement {
  return h('span', { cls: `cover ${cls}`.trim(), style: { background: def.cover } }, icon(def.icon), ...more);
}

/** A row of choices, one of them on. */
export function segments<T extends string>(items: readonly { id: T; label: string; icon?: IconName }[], on: T, pick: (id: T) => void): HTMLElement {
  return h('div', { cls: 'segs' }, ...items.map((i) => h('button', { cls: `seg${i.id === on ? ' seg--on' : ''}`, onclick: () => pick(i.id) }, i.icon ? icon(i.icon) : null, i.label)));
}

export function toggle(on: boolean, label: string, flip: () => void): HTMLElement {
  const b = h('button', { cls: `toggle${on ? ' toggle--on' : ''}`, onclick: flip }, h('span', { cls: 'toggle__knob' }));
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(on));
  b.setAttribute('aria-label', label);
  return b;
}

/** Typing in a field must not reach the game keys, but Esc and up/down still belong to the menu (close, move out of the field). */
export function keepTyping(e: KeyboardEvent): void {
  if (e.key !== 'Escape' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') e.stopPropagation();
}

/** Joining by code: a field and a button. */
export function joinBox(ctx: LauncherCtx): HTMLElement {
  const input = h('input', { cls: 'input input--code', placeholder: 'Mã phòng', maxLength: 9 });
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
  return h('div', { cls: 'joinbox row' }, input, h('button', { cls: 'btn btn--go', text: 'Vào phòng', onclick: join }));
}
