import type { GameId } from '@starlight/party-sim';
import type { History } from '../../history';
import type { LauncherStore } from '../../store';
import { clear, h } from '../dom';
import { face } from '../face';
import { hintBar } from '../hints';
import { icon, type IconName } from '../icons';
import type { LaunchChoice, LauncherCtx, PublicRoom, Route, SheetId } from './ctx';
import { focusHome, homePage } from './home';
import { friendsPage, joinPage, settingsPage } from './pages';
import { profilePage } from './profile';

export interface LauncherOptions {
  store: LauncherStore;
  history: History;
  /** The room a shared link points to: the launcher offers it first. */
  inviteCode: string;
  rooms: () => Promise<PublicRoom[] | null>;
  toast: (t: string) => void;
  now?: () => number;
  /** The game in focus changed (the 3D scene follows it). */
  onFocus?: (game: GameId) => void;
}

const SHEETS: Record<SheetId, { title: string; icon: IconName; page: (ctx: LauncherCtx) => HTMLElement }> = {
  join: { title: 'Vào phòng', icon: 'code', page: joinPage },
  friends: { title: 'Bạn bè', icon: 'friends', page: friendsPage },
  profile: { title: 'Hồ sơ và lịch sử', icon: 'history', page: profilePage },
  settings: { title: 'Cài đặt', icon: 'gear', page: settingsPage },
};

/**
 * The launcher: the 3D scene fills the screen, the games are a row along the bottom, and the one in focus has a card with
 * everything about it and the button to start. Friends, settings, the profile with the history, and "join a room" open as
 * panels. Resolves once the player starts or joins something, and removes itself.
 */
export function showLauncher(root: HTMLElement, opts: LauncherOptions): Promise<LaunchChoice> {
  return new Promise((resolve) => {
    const wrap = h('div', { cls: 'screen launcher' });
    const bar = h('header', { cls: 'topbar' });
    const content = h('main', { cls: 'content' });
    const sheet = h('div', { cls: 'sheet' });
    sheet.style.display = 'none';
    wrap.append(bar, content, sheet);
    let route: Route = { page: 'home' };

    const ctx: LauncherCtx = {
      store: opts.store,
      history: opts.history,
      now: opts.now ?? (() => Date.now()),
      rooms: opts.rooms,
      toast: opts.toast,
      focus: (g) => opts.onFocus?.(g),
      choose: (c) => {
        if (opts.store.profile.name === '') {
          opts.toast('Hãy đặt tên của bạn trước.');
          go({ page: 'profile' });
          return;
        }
        if (c.kind !== 'join') opts.store.setLastGame(c.game);
        wrap.remove();
        resolve(c);
      },
      go: (r) => go(r),
      changed: () => drawBar(),
    };

    function go(r: Route): void {
      route = r;
      drawBar();
      if (r.page === 'home') {
        sheet.style.display = 'none';
        focusHome(content);
        return;
      }
      const s = SHEETS[r.page];
      const title = r.page === 'profile' && opts.store.profile.name === '' ? 'Bạn tên gì?' : s.title;
      clear(sheet);
      sheet.append(
        h('div', { cls: `sheet__panel sheet__panel--${r.page}`, data: { sheet: r.page } },
          h('div', { cls: 'sheet__head' }, h('h1', { cls: 'big', text: title }), h('button', { cls: 'btn btn--icon sheet__close', title: 'Đóng (Esc)', onclick: () => go({ page: 'home' }) }, icon('close', 'Đóng'))),
          s.page(ctx)),
      );
      sheet.style.display = '';
      sheet.querySelector<HTMLElement>('input, .seg--on, button:not(.sheet__close)')?.focus();
    }
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) go({ page: 'home' });
    });

    function drawBar(): void {
      const p = opts.store.profile;
      const button = (id: SheetId, label: string) =>
        h('button', { cls: `btn topbar__btn${route.page === id ? ' btn--on' : ''}`, title: SHEETS[id].title, onclick: () => go({ page: id }) }, icon(SHEETS[id].icon), label);
      clear(bar);
      bar.append(
        h('div', { cls: 'topbar__logo big', text: 'Sàn chơi' }),
        h('div', { cls: 'grow' }),
        button('join', 'Nhập mã'),
        button('friends', 'Bạn bè'),
        button('settings', 'Cài đặt'),
        h('button', { cls: `btn topbar__me${route.page === 'profile' ? ' btn--on' : ''}`, title: SHEETS.profile.title, onclick: () => go({ page: 'profile' }) }, face(p.color), h('b', { cls: 'topbar__name', text: p.name || 'Đặt tên' })),
      );
    }

    root.append(wrap);
    drawBar();
    if (opts.inviteCode) {
      content.append(
        h('div', { cls: 'invite card row' }, icon('link'), h('span', {}, 'Bạn được mời vào phòng ', h('b', { text: opts.inviteCode })),
          h('button', { cls: 'btn btn--go', text: 'Vào ngay', onclick: () => ctx.choose({ kind: 'join', code: opts.inviteCode }) })),
      );
    }
    content.append(homePage(ctx), hintBar([['← →', 'Chọn game'], ['Enter', 'Chơi'], ['W A S D', 'Đi bộ']]));
    if (opts.store.profile.name === '') go({ page: 'profile' });
    else focusHome(content);
  });
}
