import { beanHex, TEAM_HEX } from '../palette';
import { h } from './dom';

/** The bean of somebody whose colour is not settled. */
export const ANY_HEX = '#c6cbe2';

/** The CSS variable with the picture of a bean: in its own colour, or in a team's colour with its own as a headband. `color` -1: any. */
export const faceVar = (color: number, team = -1): string => (color < 0 ? '--bean-any' : team >= 0 ? `--bean-${color}-t${team}` : `--bean-${color}`);

/** A small picture of somebody's bean. Until the pictures are taken it is a dot of the same colour. `color` -1: nobody yet. */
export function face(color: number, team = -1): HTMLElement {
  const hex = color < 0 ? ANY_HEX : team >= 0 ? TEAM_HEX[team] : beanHex(color);
  const e = h('i', { cls: 'face' });
  e.style.setProperty('background-image', `var(${faceVar(color < 0 ? -1 : color % 8, team)}, radial-gradient(circle at 50% 55%, ${hex} 58%, transparent 60%))`);
  return e;
}
