import { EMPTY_SEAT, type Spot } from '../partyScene';
import type { PlayerRow } from '../playable';
import type { Projector } from '../scene/project';
import { h } from './dom';
import { icon } from './icons';

/** A round trip this long is felt, ms. */
const SLOW_PING = 180;

interface Plate {
  head: HTMLElement;
  foot: HTMLElement;
  key: string;
}

/** What a player has to show for themselves in this room. */
export function record(p: PlayerRow, cup: boolean): string {
  const parts = cup ? [`${p.pts} điểm`] : [];
  if (p.wins > 0) parts.push(`${p.wins} thắng`);
  if (p.streak > 1) parts.push(`chuỗi ${p.streak}`);
  if (parts.length > 0) return parts.join(' · ');
  if (p.rounds > 0) return `${p.rounds} ván`;
  return p.bot ? 'Máy' : 'Mới vào';
}

/** The words around everybody on the stage of the room: the name over the head, the record and the ping under the feet. */
export class SeatPlates {
  readonly el = h('div', { cls: 'plates seats' });
  private readonly plates = new Map<string, Plate>();
  private readonly at = { x: 0, y: 0 };
  private readonly invite: HTMLElement;

  constructor(onInvite: () => void) {
    this.invite = h('button', { cls: 'btn seat__invite', onclick: onInvite }, icon('plus'), 'Mời thêm bạn');
    this.invite.style.display = 'none';
    this.el.append(this.invite);
  }

  /** `spots`: where everybody stands now (see `PartyScene`). */
  update(players: readonly PlayerRow[], cup: boolean, spots: readonly Spot[], project: Projector): void {
    for (const [id, p] of this.plates) {
      if (players.some((q) => q.id === id)) continue;
      p.head.remove();
      p.foot.remove();
      this.plates.delete(id);
    }
    for (const p of players) {
      let q = this.plates.get(p.id);
      if (!q) {
        q = { head: h('div', { cls: 'plate' }), foot: h('div', { cls: 'seat__foot' }), key: '' };
        this.plates.set(p.id, q);
        this.el.append(q.head, q.foot);
      }
      const ping = p.pingMs === null ? null : Math.round(p.pingMs);
      const key = JSON.stringify([p.name, p.ready, p.host, p.away, p.mine, record(p, cup), ping]);
      if (key === q.key) continue;
      q.key = key;
      q.head.className = `plate seat__head${p.mine ? ' plate--me' : ''}${p.ready ? ' seat__head--ready' : ''}`;
      q.head.replaceChildren(...[p.host ? icon('crown', 'Chủ phòng') : null, h('span', { cls: 'seat__name', text: p.name }), p.away ? icon('away', 'Đang vắng') : p.ready ? icon('check', 'Đã sẵn sàng') : null].filter((e) => e !== null));
      q.foot.replaceChildren(
        h('b', { text: record(p, cup) }),
        p.away ? h('span', { cls: 'seat__ping', text: 'Đang vắng' }) : ping !== null ? h('span', { cls: `seat__ping num${ping >= SLOW_PING ? ' seat__ping--slow' : ''}`, text: `${ping} ms` }) : '',
      );
    }
    let empty = false;
    for (const s of spots) {
      if (s.id === EMPTY_SEAT) {
        empty = true;
        this.put(this.invite, project(s.x, s.top, s.z, this.at), -50, -28);
        continue;
      }
      const q = this.plates.get(s.id);
      if (!q) continue;
      this.put(q.head, project(s.x, s.top, s.z, this.at), -100);
      this.put(q.foot, project(s.x, s.feet, s.z - 0.4, this.at), 0);
    }
    const show = empty ? '' : 'none';
    if (this.invite.style.display !== show) this.invite.style.display = show;
  }

  private put(e: HTMLElement, at: { x: number; y: number }, lift: number, side = -50): void {
    const t = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0) translate(${side}%, ${lift}%)`;
    if (e.style.transform !== t) e.style.transform = t;
  }
}
