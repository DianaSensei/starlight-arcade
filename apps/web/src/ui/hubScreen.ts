import { GAMES, gameInfo } from '../games';
import { beanHex } from '../palette';
import type { HubState, Playable, PlayerRow } from '../playable';
import { Backdrop } from './backdrop';
import { clear, h, Keyed } from './dom';
import { hintBar } from './hints';
import type { Toasts } from './toasts';

const badge = (text: string, title: string) => h('span', { cls: 'badge', text, title });

/** One place in the room: a bean avatar and a name, or an empty seat. */
function slot(p: PlayerRow | null, cup = false): HTMLElement {
  if (!p) return h('div', { cls: 'slot slot--empty' }, h('span', { cls: 'slot__ghost', text: '＋' }), h('span', { cls: 'slot__name', text: 'Đang chờ…' }));
  return h(
    'div',
    { cls: `slot${p.mine ? ' slot--me' : ''}${p.away ? ' slot--away' : ''}${p.spectator ? ' slot--watch' : ''}${p.ready ? ' slot--ready' : ''}` },
    h('span', { cls: 'slot__bean', style: { background: p.colorIndex >= 0 ? beanHex(p.colorIndex) : '#8793b0' } }, h('span', { cls: 'slot__eyes', text: '• •' })),
    h('span', { cls: 'slot__name', text: cup ? `${p.name} · ${p.pts} đ` : p.name }),
    h('span', { cls: 'slot__tags' }, p.mine && badge('bạn', 'Đây là bạn'), p.host && badge('👑', 'Chủ phòng: chọn trò chơi'), p.bot && badge('🤖', 'Máy chơi'), p.spectator && badge('👁', 'Đang xem, vòng sau mới chơi'), p.away && badge('⏳', 'Mất kết nối hoặc đã rời tab')),
    h('span', { cls: `slot__state${p.ready ? ' on' : ''}`, text: p.ready ? '✓ Sẵn sàng' : p.spectator ? 'Đang xem' : 'Chưa sẵn sàng' }),
  );
}

/** The room before a round: the game, the people, and the ready button. Everything it reads comes from `HubState`. */
export class HubScreen {
  readonly el = h('div', { cls: 'screen lobby' });
  private readonly keyed = new Keyed();
  private readonly backdrop = new Backdrop();
  /** The ping text: written alone every frame, so a changing ping does not rebuild the whole room (which dropped clicks and focus). */
  private ping: HTMLElement | null = null;

  constructor(
    private readonly game: () => Playable,
    private readonly toasts: Toasts,
  ) {}

  render(s: HubState): void {
    const pingText = s.pingMs !== null ? `ping ${Math.round(s.pingMs)} ms` : '';
    if (!this.keyed.changed({ ...s, pingMs: s.pingMs === null ? null : 0 })) {
      if (this.ping) this.ping.textContent = pingText;
      return;
    }
    const g = this.game();
    // Keep the keyboard focus where it was (by position), instead of throwing it back to the ready button.
    const was = [...this.el.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    this.ping = null;
    const info = gameInfo(s.selected);
    clear(this.el);
    this.backdrop.show(s.selected);

    // Top: the room, and the way out.
    const top = h('header', { cls: 'lobby__top' });
    if (s.mode === 'online') {
      top.append(
        h('div', { cls: 'lobby__room' }, h('span', { cls: 'room__label', text: 'Mã phòng' }), h('span', { cls: 'room__code', text: s.roomCode ?? '—' })),
        h('button', { cls: 'btn btn--small', text: 'Chép mã', disabled: !s.roomCode, onclick: () => void this.copy(s.roomCode, 'Đã chép mã phòng') }),
        h('button', { cls: 'btn btn--small', text: 'Chép link mời', disabled: !s.inviteLink, onclick: () => void this.copy(s.inviteLink, 'Đã chép link mời') }),
      );
    } else top.append(h('div', { cls: 'lobby__room' }, h('span', { cls: 'room__label', text: 'Chơi với máy' }), h('span', { cls: 'room__sub', text: 'Bot sẽ chơi cùng bạn.' })));
    top.append(h('div', { cls: 'topbar__grow' }), ...(s.pingMs !== null ? [(this.ping = h('span', { cls: 'start__ping', text: pingText }))] : []), h('button', { cls: 'btn btn--small btn--ghost', text: s.mode === 'online' ? 'Rời phòng' : 'Về màn hình đầu', onclick: () => g.leave() }));

    // The game, and (for whoever may) a way to change it.
    const picker = h(
      'div',
      { cls: 'picker' },
      h('div', { cls: 'picker__label', text: s.canPick ? 'Đổi trò chơi' : 'Chủ phòng đang chọn trò chơi' }),
      h('div', { cls: 'picker__row' }, ...GAMES.map((def, i) => h('button', { cls: `tile${def.id === s.selected ? ' tile--on' : ''}${s.canPick ? '' : ' tile--locked'}`, title: s.canPick ? `${def.name} (phím ${i + 1})` : 'Chủ phòng chọn trò chơi', onclick: s.canPick && def.id !== s.selected ? () => g.pick(def.id) : undefined }, h('span', { cls: 'tile__icon', style: { background: def.cover }, text: def.icon }), h('span', { cls: 'tile__name', text: def.name })))),
    );
    // The cup: a few rounds in a row, the games taking turns, points by place.
    const cup =
      s.mode !== 'online'
        ? null
        : h(
            'div',
            { cls: 'picker cupbar' },
            h('div', { cls: 'picker__label', text: s.cup.total > 0 ? (s.cup.done > 0 ? `Giải đấu · vòng ${s.cup.done + 1}/${s.cup.total}` : `Giải đấu ${s.cup.total} vòng · các trò lần lượt, điểm theo hạng`) : s.cup.canSet ? 'Giải đấu' : 'Chủ phòng có thể mở giải đấu' }),
            h('div', { cls: 'picker__row' }, ...[0, 3, 5].map((n) => h('button', { cls: `btn btn--small${n === s.cup.total ? ' btn--go' : ' btn--ghost'}`, text: n === 0 ? 'Tắt' : `${n} vòng`, disabled: !s.cup.canSet, onclick: n !== s.cup.total ? () => g.setCup(n) : undefined }))),
          );
    const hero = h('div', { cls: 'lobby__hero' }, h('div', { cls: 'bp__kicker' }, h('span', { cls: 'chip', text: info.tag })), h('h1', { cls: 'bp__title', text: info.name }), h('p', { cls: 'bp__blurb', text: info.blurb }), h('div', { cls: 'lobby__hint', text: `Mẹo: ${info.hint}` }), picker, cup);

    // The line-up of the room.
    const seated = s.players.filter((p) => !p.spectator);
    const watching = s.players.filter((p) => p.spectator);
    const seats: (PlayerRow | null)[] = [...seated, ...Array.from({ length: Math.max(0, s.maxPlayers - seated.length) }, () => null)];
    const lineup = h('div', { cls: 'lobby__people' }, h('div', { cls: 'picker__label', text: `Người chơi ${seated.length}/${s.maxPlayers}${watching.length ? ` · ${watching.length} đang xem` : ''}` }), h('div', { cls: 'slots' }, ...seats.map((p) => slot(p, s.cup.total > 0)), ...watching.map((p) => slot(p, s.cup.total > 0))));

    // Ready.
    const status = s.status !== 'online' ? h('div', { cls: 'hub__status', text: s.status === 'connecting' ? 'Đang kết nối…' : s.status === 'reconnecting' ? 'Mất kết nối, đang nối lại…' : 'Đã ngắt kết nối' }) : null;
    const waiting = s.mode === 'online' ? `${s.readyCount}/${s.needCount} sẵn sàng` : `${s.needCount} người chơi`;
    const ready = h('button', { cls: `btn btn--big lobby__ready ${s.meReady ? 'btn--ghost' : 'btn--go'}`, text: s.readyLabel, disabled: !s.canReady, onclick: () => g.ready() });
    const start = h('div', { cls: 'lobby__start' }, status, ready, h('div', { cls: 'readybar' }, h('div', { cls: 'readybar__fill', style: { width: `${s.needCount > 0 ? Math.min(100, (s.readyCount / s.needCount) * 100) : 0}%` } })), h('div', { cls: 'start__count', text: waiting }));

    this.el.append(this.backdrop.el, top, hero, start, lineup, hintBar([['← → ↑ ↓', 'Chọn'], ['Enter', 'Xác nhận'], [`1 – ${GAMES.length}`, 'Đổi trò (chủ phòng)']]));
    // The ready button has the focus, so Enter readies up.
    const buttons = [...this.el.querySelectorAll('button')];
    const back = was >= 0 ? buttons[was] : undefined;
    if (back && !back.disabled) back.focus({ preventScroll: true });
    else if (!this.el.contains(document.activeElement)) ready.focus({ preventScroll: true });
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
