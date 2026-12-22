import { h } from './dom';

/** The row of key prompts at the bottom of a screen, like a console menu. */
export function hintBar(items: readonly (readonly [string, string])[]): HTMLElement {
  return h('footer', { cls: 'hints' }, ...items.map(([key, label]) => h('span', { cls: 'hint' }, h('kbd', { cls: 'hint__key', text: key }), h('span', { text: label }))));
}
