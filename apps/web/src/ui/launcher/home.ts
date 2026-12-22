import { GAMES, gameInfo } from '../../games';
import type { MatchRecord } from '../../history';
import { ago } from '../../store';
import { h } from '../dom';
import { icon, type IconName } from '../icons';
import type { Dir } from '../nav';
import type { LauncherCtx, PublicRoom } from './ctx';
import { cover, segments } from './parts';

type Mode = 'friends' | 'public' | 'solo';
const MODES: readonly { id: Mode; label: string; icon: IconName; note: string }[] = [
  { id: 'friends', label: 'Với bạn', icon: 'lock', note: 'Phòng riêng: bạn gửi mã hoặc link cho bạn bè.' },
  { id: 'public', label: 'Công khai', icon: 'globe', note: 'Ai cũng thấy phòng này và vào được.' },
  { id: 'solo', label: 'Với máy', icon: 'bot', note: 'Vào ngay với 3 máy, không cần mạng.' },
];

const fact = (name: IconName, text: string, title: string) => h('span', { cls: 'tag', title }, icon(name), text);

/** The rooms to join for a game (undefined: still asking, null: no answer from the server). */
function roomList(ctx: LauncherCtx, rooms: PublicRoom[] | null | undefined, game: string): HTMLElement[] {
  if (rooms === undefined) return [];
  if (rooms === null) return [h('p', { cls: 'home__offline', text: 'Chưa nối được máy chủ. Bạn vẫn chơi với máy được.' })];
  const open = rooms.filter((r) => r.game === game);
  return open.slice(0, 3).map((r) => {
    const full = r.players >= r.max;
    return h('button', { cls: 'btn home__room', disabled: full, title: `Vào phòng ${r.code}`, onclick: () => ctx.choose({ kind: 'join', code: r.code }) },
      h('span', { cls: 'grow home__host', text: `Phòng của ${r.host || r.code}` }), r.inRound ? h('span', { cls: 'soft', text: 'đang chơi' }) : null, h('b', { cls: 'num', text: full ? 'Đầy' : `${r.players}/${r.max}` }));
  });
}

/** The last few rounds, each a way into the history. */
function recentCard(ctx: LauncherCtx, list: readonly MatchRecord[]): HTMLElement {
  return h('button', { cls: 'card home__recent', title: 'Mở lịch sử', onclick: () => ctx.go({ page: 'profile' }) },
    h('span', { cls: 'home__recenthead' }, h('b', { text: 'Trận gần đây' }), h('span', { cls: 'soft', text: 'Xem tất cả' })),
    ...list.map((r) =>
      h('span', { cls: 'home__past' }, cover(gameInfo(r.game), 'cover--s'), h('span', { cls: 'grow' }, h('b', { text: r.title }), h('span', { cls: 'soft', text: ago(r.at, ctx.now()) })), r.won ? icon('crown', 'Thắng') : null)));
}

/**
 * The home screen: a card for the game in focus and a row with all the games. The focus moves along the row with the
 * arrow keys or a gamepad (see `nav.ts`), and choosing the game that is in focus already starts it.
 */
export function homePage(ctx: LauncherCtx): HTMLElement {
  let sel = Math.max(0, GAMES.findIndex((g) => g.id === ctx.store.lastGame));
  let mode: Mode = 'friends';
  let rooms: PublicRoom[] | null | undefined;
  const card = h('section', { cls: 'card home__card' });

  const play = async () => {
    const game = GAMES[sel].id;
    if (mode === 'solo') return ctx.choose({ kind: 'solo', game });
    // An online room with no server would sit on "reconnecting" for ever: ask once more, and say so if there is no answer.
    if (rooms === null) {
      rooms = await ctx.rooms();
      if (rooms === null) return ctx.toast('Chưa nối được máy chủ. Bạn chọn «Với máy» để chơi ngay nhé.');
    }
    ctx.choose({ kind: 'create', game, isPublic: mode === 'public' });
  };
  const roomBox = h('div', { cls: 'home__rooms' });
  const fillRooms = () => roomBox.replaceChildren(...roomList(ctx, rooms, GAMES[sel].id));
  const modeBox = h('div', { cls: 'home__modes' });
  const drawModes = (refocus = false) => {
    const row = segments(MODES, mode, (m) => {
      mode = m;
      drawModes(true);
    });
    modeBox.replaceChildren(row, h('p', { cls: 'soft', text: MODES.find((m) => m.id === mode)?.note ?? '' }));
    if (refocus) row.querySelector<HTMLElement>('.seg--on')?.focus();
  };
  const start = h('button', { cls: 'btn btn--go btn--big home__play', onclick: () => void play() }, icon('play'), 'Chơi');

  const tiles = GAMES.map((def, k) => {
    const clip = h('video', { cls: 'gtile__clip' });
    clip.muted = clip.loop = clip.playsInline = true;
    clip.preload = 'metadata';
    clip.src = `previews/${def.id}.webm`;
    clip.addEventListener('error', () => clip.remove());
    let already = false;
    const t = h('button', { cls: 'gtile', title: def.name, onclick: (e) => {
      // A click on another game only brings it forward; Enter (no pointer: detail 0) and a click on this one play it.
      if (e.detail === 0 || already) void play();
    } }, cover(def, 'gtile__art', clip), h('span', { cls: 'gtile__name', text: def.name }));
    t.addEventListener('pointerdown', () => (already = sel === k));
    t.addEventListener('focus', () => select(k));
    // Chosen by walking up to its portal.
    t.addEventListener('pick', () => {
      const inRow = tiles.includes(document.activeElement as HTMLButtonElement);
      select(k);
      if (inRow) t.focus({ preventScroll: true });
    });
    return t;
  });

  const select = (k: number, force = false) => {
    if (k === sel && !force) return;
    sel = k;
    const def = GAMES[k];
    tiles.forEach((t, i) => {
      t.classList.toggle('gtile--on', i === k);
      const clip = t.querySelector('video');
      if (i === k) void Promise.resolve(clip?.play()).catch(() => {});
      else clip?.pause();
    });
    const best = ctx.history.totals().games[def.id]?.best ?? 0;
    card.replaceChildren(
      h('div', { cls: 'row home__head' }, cover(def), h('div', { cls: 'grow' }, h('h1', { cls: 'big home__title', text: def.name }), h('span', { cls: 'soft', text: def.tag }))),
      h('p', { cls: 'home__blurb', text: def.blurb }),
      h('div', { cls: 'row row--wrap home__facts' },
        fact('friends', `${def.minPlayers}–${def.maxPlayers} người`, 'Số người chơi'),
        fact('clock', def.duration, 'Một ván'),
        best > 0 ? fact('crown', `Kỷ lục ${best} ${def.unit ?? ''}`.trim(), 'Kỷ lục của bạn') : null),
      modeBox,
      start,
      roomBox,
    );
    fillRooms();
    ctx.focus(def.id);
  };
  drawModes();
  select(sel, true);
  void ctx.rooms().then((r) => {
    rooms = r;
    fillRooms();
  });

  const past = ctx.history.list().slice(0, 2);
  const page = h('div', { cls: 'home', data: { nav: 'home' } }, h('div', { cls: 'home__side' }, card, past.length ? recentCard(ctx, past) : null), h('nav', { cls: 'home__strip' }, ...tiles));
  // Up from the row of games leads to the play button and back down to the game, wherever they stand on the page.
  page.addEventListener('navmove', (e) => {
    const dir = (e as CustomEvent<Dir>).detail;
    const at = document.activeElement;
    if (dir === 'up' && tiles.some((t) => t === at)) start.focus();
    else if (dir === 'down' && at === start && roomBox.childElementCount === 0) tiles[sel].focus({ preventScroll: true });
    else return;
    e.preventDefault();
  });
  return page;
}

/** The focus goes to the chosen game. */
export function focusHome(content: HTMLElement): void {
  content.querySelector<HTMLElement>('.gtile--on')?.focus({ preventScroll: true });
}
