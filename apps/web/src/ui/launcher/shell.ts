import type { LauncherStore } from '../../store';
import { clear, h } from '../dom';
import type { LaunchChoice, LauncherCtx, PublicRoom, Route, SheetId } from './ctx';
import { Backdrop } from '../backdrop';
import { hintBar } from '../hints';
import { deckPage, friendsPage, joinPage, profilePage, settingsPage } from './pages';
import { avatar } from './parts';

export interface LauncherOptions {
  store: LauncherStore;
  /** The room a shared link points to: the launcher offers it first. */
  inviteCode: string;
  rooms: () => Promise<PublicRoom[] | null>;
  toast: (t: string) => void;
  now?: () => number;
  /** The game in focus changed (the 3D stage follows it). */
  onFocus?: (game: import('@starlight/party-sim').GameId | null) => void;
}

const SHEET_TITLE: Record<SheetId, string> = { friends: 'Bạn bè', settings: 'Cài đặt', profile: 'Hồ sơ', join: 'Vào phòng' };

/**
 * The launcher, console style: the picture of the game in focus fills the screen, a menu runs along the top, the games
 * are a row of big tiles and the key prompts are at the bottom. Friends, settings, the profile and "join a room" open as
 * panels. Resolves once the player starts or joins something, and removes itself.
 */
export function showLauncher(root: HTMLElement, opts: LauncherOptions): Promise<LaunchChoice> {
  return new Promise((resolve) => {
    const wrap = h('div', { cls: 'screen launcher' });
    const backdrop = new Backdrop();
    const bar = h('header', { cls: 'topbar' });
    const content = h('main', { cls: 'content' });
    const sheet = h('div', { cls: 'sheet' });
    sheet.style.display = 'none';
    wrap.append(backdrop.el, bar, content, sheet, hintBar([['← →', 'Chọn game'], ['Enter', 'Chơi'], ['W A S D', 'Đi bộ']]));
    let route: Route = { page: 'deck' };

    const ctx: LauncherCtx = {
      store: opts.store,
      now: opts.now ?? (() => Date.now()),
      rooms: opts.rooms,
      toast: opts.toast,
      backdrop: (g) => {
        backdrop.show(g);
        opts.onFocus?.(g);
      },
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
      if (r.page === 'deck') {
        sheet.style.display = 'none';
        focusDeck(content);
        return;
      }
      clear(sheet);
      const body = r.page === 'friends' ? friendsPage(ctx) : r.page === 'settings' ? settingsPage(ctx) : r.page === 'join' ? joinPage(ctx) : profilePage(ctx);
      sheet.append(h('div', { cls: 'sheet__panel', data: { sheet: r.page } }, h('button', { cls: 'btn btn--small btn--ghost sheet__close', text: '✕ Đóng', title: SHEET_TITLE[r.page], onclick: () => go({ page: 'deck' }) }), body));
      sheet.style.display = '';
      (sheet.querySelector('input, .seg--on, .swatch--on, button:not(.sheet__close)') as HTMLElement | null)?.focus();
    }
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) go({ page: 'deck' });
    });
    function drawBar(): void {
      const p = opts.store.profile;
      const icon = (id: SheetId, glyph: string, tip: string) => h('button', { cls: `iconbtn${route.page === id ? ' iconbtn--on' : ''}`, text: glyph, title: tip, onclick: () => go({ page: id }) });
      clear(bar);
      bar.append(
        h('div', { cls: 'topbar__logo' }, h('span', { text: 'Sàn' }), h('span', { cls: 'menu__logo2', text: 'chơi' })),
        h('div', { cls: 'topbar__grow' }),
        icon('join', '⌨', 'Nhập mã phòng'),
        icon('friends', '👥', 'Bạn bè'),
        icon('settings', '⚙', 'Cài đặt'),
        h('button', { cls: `me${route.page === 'profile' ? ' me--on' : ''}`, title: 'Hồ sơ', onclick: () => go({ page: 'profile' }) }, avatar(p.name || '?', p.color, 36), h('b', { cls: 'me__name', text: p.name || 'Đặt tên' })),
      );
    }

    root.append(wrap);
    drawBar();
    if (opts.inviteCode) {
      content.append(h('div', { cls: 'invite' }, h('span', { text: `Bạn được mời vào phòng ${opts.inviteCode}` }), h('button', { cls: 'btn btn--go btn--small', text: 'Vào ngay', onclick: () => ctx.choose({ kind: 'join', code: opts.inviteCode }) })));
    }
    content.append(deckPage(ctx));
    if (opts.store.profile.name === '') go({ page: 'profile' });
    else focusDeck(content);
  });
}

/** The focus goes to the chosen game, or to the play button when the 3D scene stands in for the row of tiles. */
function focusDeck(content: HTMLElement): void {
  const tile = content.querySelector<HTMLElement>('.tile3--on');
  tile?.focus();
  if (document.activeElement !== tile) content.querySelector<HTMLElement>('.bp__play')?.focus();
}
