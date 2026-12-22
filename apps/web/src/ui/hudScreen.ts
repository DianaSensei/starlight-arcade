import { gameInfo } from '../games';
import { beanHex, TEAM_HEX } from '../palette';
import type { HudState } from '../playable';
import { clear, h, Keyed } from './dom';

/** The mid-round events: icon, name, colour (kind = index, as EVENT_* in party-sim). */
const EVENTS = [null, ['💨', 'Gió thổi', '#9fe8ff'], ['🌟', 'Sao vàng ×2', '#ffd34d'], ['🌋', 'Động đất', '#ff7a45'], ['🖌️', 'Cọ lớn', '#ff7ad9']] as const;

/** The in-game screen: a top bar, the scoreboard, the shove bar and a hint. It never takes clicks except the menu button. */
export class HudScreen {
  readonly el = h('div', { cls: 'screen hud' });
  private readonly keyed = new Keyed();
  private readonly topBar = h('div', { cls: 'hud__top' });
  private readonly board = h('div', { cls: 'panel hud__board' });
  private readonly banner = h('div', { cls: 'hud__banner' });
  private readonly count = h('div', { cls: 'hud__count' });
  private readonly shove = h('div', { cls: 'hud__shovefill' });
  private readonly dash = h('div', { cls: 'hud__dashfill' });
  private readonly event = h('div', { cls: 'hud__event' }, h('span', { cls: 'hud__eventicon' }), h('span', { cls: 'hud__eventname' }), h('div', { cls: 'hud__eventbar' }, h('div', { cls: 'hud__eventfill' })));
  private readonly hint = h('div', { cls: 'hud__hint' });
  private readonly power = h('div', { cls: 'hud__power' }, h('span', { cls: 'hud__powericon' }), h('span', { cls: 'hud__powername' }), h('div', { cls: 'hud__powerbar' }, h('div', { cls: 'hud__powerfill' })));
  private readonly net = h('div', { cls: 'hud__net' });
  private readonly map = h('div', { cls: 'hud__map' });
  private lastCount = -1;

  constructor(onMenu: () => void) {
    this.el.append(
      this.net,
      h('button', { cls: 'btn btn--small hud__menu', text: '☰', title: 'Menu (Esc)', onclick: onMenu }),
      this.topBar,
      this.board,
      this.banner,
      this.count,
      this.power,
      this.event,
      this.map,
      h('div', { cls: 'hud__bottom' }, h('div', { cls: 'hud__bars' }, h('div', { cls: 'hud__shove', title: 'Space: đẩy' }, this.shove), h('div', { cls: 'hud__dash', title: 'Shift: lao' }, this.dash)), this.hint),
    );
  }

  /** The fps and ping line (a setting). */
  showStats = true;

  render(s: HudState, fps: number): void {
    const def = gameInfo(s.game);
    // Things that change every frame are written straight; the rest only when they change.
    this.shove.style.width = `${Math.max(0, Math.min(1, s.shoveReady)) * 100}%`;
    this.shove.classList.toggle('ready', s.shoveReady >= 1);
    this.dash.style.width = `${Math.max(0, Math.min(1, s.dashReady)) * 100}%`;
    this.dash.classList.toggle('ready', s.dashReady >= 1);
    this.map.textContent = s.mapName;
    this.map.style.display = s.mapName ? '' : 'none';
    // The event of the moment: what it is, which way the wind blows, how long it has left.
    const ev = s.phase === 'playing' ? EVENTS[s.event.kind] ?? null : null;
    this.event.style.display = ev ? '' : 'none';
    if (ev) {
      this.event.style.setProperty('--ec', ev[2]);
      const arrow = s.event.kind === 1 ? ` <span style="display:inline-block;transform:rotate(${s.event.dir * 45}deg)">↑</span>` : '';
      this.event.children[0].textContent = ev[0];
      (this.event.children[1] as HTMLElement).innerHTML = `${ev[1]}${arrow}`;
      (this.event.querySelector('.hud__eventfill') as HTMLElement).style.width = `${Math.max(0, Math.min(1, s.event.frac)) * 100}%`;
    }
    const P = [null, ['⚡', 'Tăng tốc', '#28e7ff'], ['🛡', 'Khiên', '#8cc0ff'], ['💥', 'Đẩy mạnh', '#ff8a3d']] as const;
    const pw = s.phase === 'playing' ? P[s.power] ?? null : null;
    this.power.style.display = pw ? '' : 'none';
    if (pw) {
      this.power.style.setProperty('--pc', pw[2]);
      this.power.children[0].textContent = pw[0];
      this.power.children[1].textContent = pw[1];
      (this.power.querySelector('.hud__powerfill') as HTMLElement).style.width = `${Math.max(0, Math.min(1, s.powerFrac)) * 100}%`;
    }
    this.net.style.display = this.showStats || s.status !== 'online' ? '' : 'none';
    this.net.textContent = `${Math.round(fps)} fps${s.pingMs !== null ? `  ·  ping ${Math.round(s.pingMs)} ms` : ''}${s.status !== 'online' ? '  ·  mất kết nối' : ''}`;
    const n = Math.max(1, Math.ceil(s.countdown));
    if (s.phase === 'countdown') {
      if (n !== this.lastCount) {
        this.lastCount = n;
        this.count.textContent = String(n);
        this.count.classList.remove('pop');
        void this.count.offsetWidth; // restart the animation
        this.count.classList.add('pop');
      }
    } else if (this.lastCount !== -1) {
      this.lastCount = -1;
      this.count.textContent = '';
    }
    if (!this.keyed.changed({ ...s, countdown: 0, mapName: s.mapName, shoveReady: 0, dashReady: 0, event: { kind: 0, frac: 0, dir: 0 }, pingMs: 0, powerFrac: 0 })) return;
    clear(this.topBar);
    this.topBar.append(h('span', { cls: 'pill' }, h('span', { text: def.icon }), h('b', { text: def.name })), ...(s.phase === 'playing' && s.title ? [h('span', { cls: 'pill pill--light', text: s.title })] : []));
    clear(this.board);
    if (s.board.length > 0 && s.phase === 'playing') {
      this.board.append(h('div', { cls: 'panel__title', text: s.boardTitle }), ...s.board.map((r) => h('div', { cls: `row-score${r.mine ? ' me' : ''}${r.out ? ' out' : ''}` }, h('span', { cls: 'row-score__name' }, r.color !== undefined || (r.team ?? -1) >= 0 ? h('i', { cls: 'row-score__dot', style: { background: TEAM_HEX[r.team ?? -1] ?? beanHex(r.color ?? 0) } }) : null, r.name), h('b', { text: r.value }))));
      this.board.style.display = '';
    } else this.board.style.display = 'none';
    this.banner.textContent = s.banner;
    this.hint.textContent = `WASD / mũi tên: chạy  ·  Space: đẩy  ·  Shift: lao  ·  ${s.hint}`;
  }
}
