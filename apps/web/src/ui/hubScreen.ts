import { GAMES, gameInfo } from '../games';
import type { Spot } from '../partyScene';
import type { HubState, Playable, PlayerRow } from '../playable';
import type { Projector } from '../scene/project';
import { clear, h, Keyed } from './dom';
import { icon } from './icons';
import { cover, segments } from './launcher/parts';
import { SeatPlates } from './seatPlates';
import type { Toasts } from './toasts';

const CUPS = [{ id: '0', label: 'Tắt' }, { id: '3', label: '3 vòng' }, { id: '5', label: '5 vòng' }] as const;

/** "5/6 đã sẵn sàng, còn chờ Lan": who the room is waiting for. */
export function waitingFor(s: HubState): string {
  if (s.status === 'connecting') return 'Đang kết nối…';
  if (s.status === 'reconnecting') return 'Mất kết nối, đang nối lại…';
  if (s.status === 'closed') return 'Đã ngắt kết nối';
  if (s.mode === 'local') return `Bạn và ${s.needCount - 1} máy`;
  const late = s.players.filter((p) => !p.spectator && !p.away && !p.ready);
  const others = late.filter((p) => !p.mine);
  if (s.needCount <= 1) return s.meReady ? 'Sắp vào ván' : 'Gửi mã cho bạn bè, hoặc chơi thử một mình';
  const count = `${s.readyCount}/${s.needCount} đã sẵn sàng`;
  if (others.length === 0) return s.meReady ? 'Sắp vào ván' : `${count}, mọi người chờ bạn`;
  return `${count}, còn chờ ${others[0].name}${others.length > 1 ? ` và ${others.length - 1} người` : ''}`;
}

/**
 * The room before a round. The people stand on the 3D stage behind it (see `partyScene.ts`) with their names over them;
 * on the page are the code, the cup, the choice of game and the ready button. Everything comes from `HubState`.
 */
export class HubScreen {
  readonly el = h('div', { cls: 'screen lobby' });
  private readonly keyed = new Keyed();
  private readonly seats: SeatPlates;
  private readonly panels = h('div', { cls: 'lobby__panels' });
  private link: string | null = null;

  constructor(
    private readonly game: () => Playable,
    private readonly toasts: Toasts,
  ) {
    this.seats = new SeatPlates(() => void this.copy(this.link, 'Đã chép link mời'));
    this.el.append(this.seats.el, this.panels);
  }

  /** Moves the names along with the people on the stage. */
  place(s: HubState, spots: readonly Spot[], project: Projector): void {
    this.seats.update(s.players.filter((p) => !p.spectator), s.cup.total > 0, spots, project);
  }

  render(s: HubState): void {
    this.link = s.inviteLink;
    // Pings and records change on their own and belong to the names: they must not rebuild the panels (which drops clicks and focus).
    const people = s.players.map((p) => ({ name: p.name, ready: p.ready, away: p.away, spectator: p.spectator, mine: p.mine }));
    if (!this.keyed.changed({ ...s, players: people, pingMs: null })) return;
    // Keep the keyboard focus where it was (by position), instead of throwing it back to the ready button.
    const was = [...this.panels.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    clear(this.panels);
    this.panels.append(this.top(s), this.picker(s), this.start(s));
    const back = was >= 0 ? [...this.panels.querySelectorAll('button')][was] : undefined;
    const ready = this.panels.querySelector<HTMLElement>('.lobby__ready');
    if (back && !back.disabled) back.focus({ preventScroll: true });
    else if (!this.el.contains(document.activeElement)) ready?.focus({ preventScroll: true });
  }

  /** The room and the way in on the left, the cup and the way out on the right. */
  private top(s: HubState): HTMLElement {
    const g = this.game();
    const left = !s.roomCode
      ? h('div', { cls: 'card lobby__room' }, icon(s.mode === 'local' ? 'bot' : 'friends'), h('b', { text: s.mode === 'local' ? 'Chơi với máy' : 'Phòng thử' }))
      : h('div', { cls: 'card lobby__room' },
          h('div', {}, h('div', { cls: 'soft', text: 'Mã phòng' }), h('div', { cls: 'big lobby__code', text: s.roomCode })),
          h('button', { cls: 'btn', onclick: () => void this.copy(s.roomCode, 'Đã chép mã phòng') }, 'Chép mã'),
          h('button', { cls: 'btn btn--go', disabled: !s.inviteLink, onclick: () => void this.copy(s.inviteLink, 'Đã chép link mời') }, icon('link'), 'Chép link mời'));
    const watching = s.players.filter((p) => p.spectator);
    return h('header', { cls: 'lobby__top' }, left,
      watching.length ? h('div', { cls: 'card lobby__watch' }, icon('eye'), `${names(watching)} đang xem, vòng sau vào chơi`) : null,
      h('div', { cls: 'grow' }),
      s.mode === 'online' ? this.cup(s) : null,
      h('button', { cls: 'btn lobby__leave', onclick: () => g.leave() }, icon('back'), s.mode === 'online' ? 'Rời phòng' : 'Màn hình chính'));
  }

  private cup(s: HubState): HTMLElement {
    const { done, total, canSet } = s.cup;
    const label = total > 0 && done > 0 ? `Giải đấu, vòng ${done + 1}/${total}` : 'Giải đấu';
    if (!canSet) return h('div', { cls: 'card lobby__cup' }, icon('cup'), h('b', { text: total > 0 ? (done > 0 ? label : `Giải đấu ${total} vòng`) : 'Chơi từng ván' }));
    const row = segments(CUPS, String(total) as '0' | '3' | '5', (n) => Number(n) !== total && this.game().setCup(Number(n)));
    row.title = 'Các game lần lượt, mỗi vòng cộng điểm theo hạng';
    return h('div', { cls: 'card lobby__cup' }, icon('cup'), h('b', { text: label }), row);
  }

  /** The game, and (for whoever may) a way to change it. */
  private picker(s: HubState): HTMLElement {
    const g = this.game();
    const info = gameInfo(s.selected);
    const why = s.cup.done > 0 ? 'Trong giải đấu, các game đi lần lượt' : 'Chủ phòng chọn game';
    return h('section', { cls: 'card lobby__picker' },
      h('div', { cls: 'lobby__game' }, h('h1', { cls: 'big', text: info.name }), h('p', { text: info.blurb })),
      h('div', { cls: 'lobby__games' }, ...GAMES.map((def, k) => {
        const on = def.id === s.selected;
        return h('button', { cls: `pick${on ? ' pick--on' : ''}`, disabled: !s.canPick && !on, title: s.canPick ? `${def.name} (phím ${k + 1})` : why, onclick: s.canPick && !on ? () => g.pick(def.id) : undefined }, cover(def, 'pick__art'), h('span', { text: def.name }));
      })),
      s.canPick ? null : h('p', { cls: 'soft', text: `${why}.` }));
  }

  private start(s: HubState): HTMLElement {
    return h('section', { cls: 'lobby__start' },
      h('button', { cls: `btn btn--big lobby__ready${s.meReady ? '' : ' btn--go'}`, disabled: !s.canReady, onclick: () => this.game().ready() }, s.meReady ? null : icon(s.mode === 'local' ? 'play' : 'check'), s.readyLabel),
      h('div', { cls: 'lobby__status', text: waitingFor(s) }));
  }

  private async copy(text: string | null, done: string): Promise<void> {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.toasts.show(done, 2000);
    } catch {
      this.toasts.show(`Chép tay: ${text}`, 6000);
    }
  }
}

const names = (list: readonly PlayerRow[]): string => (list.length > 2 ? `${list[0].name} và ${list.length - 1} người` : list.map((p) => p.name).join(' và '));
