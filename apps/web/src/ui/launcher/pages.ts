import { GAMES, type GameDef } from '../../games';
import { BEAN_HEX } from '../../palette';
import { ago, QUALITY_PIXEL_CAP, type Look, type Quality } from '../../store';
import { h } from '../dom';
import type { Dir } from '../nav';
import type { LauncherCtx, PublicRoom } from './ctx';
import { avatar, joinBox, keepTyping, sectionTitle } from './parts';

const stat = (icon: string, label: string, value: string) => h('div', { cls: 'stat' }, h('span', { cls: 'stat__icon', text: icon }), h('span', { cls: 'stat__text' }, h('span', { cls: 'stat__label', text: label }), h('b', { text: value })));

/** The text and the rooms to join for a game, from the list the server gave (undefined: still asking, null: no answer). */
function roomsNote(rooms: PublicRoom[] | null | undefined, id: string): { text: string; open: PublicRoom[] } {
  const open = (rooms ?? []).filter((r) => r.game === id);
  const text = rooms === undefined ? 'Đang tìm phòng…' : rooms === null ? 'Không nối được máy chủ' : open.length === 0 ? 'Chưa có phòng mở' : `${open.length} phòng đang mở`;
  return { text, open };
}

/**
 * The home screen, in the style of a console's big picture mode: a row of big tiles (the focused one is raised and
 * glows), the picture behind the screen follows the focus, and under the row everything about that game and the buttons
 * to start it. Moving the focus onto a tile selects it. Arrow keys and a gamepad work everywhere (see `nav.ts`).
 */
export function deckPage(ctx: LauncherCtx): HTMLElement {
  const order = [...GAMES].sort((x, y) => Number(y.id === ctx.store.lastGame) - Number(x.id === ctx.store.lastGame));
  let sel = 0;
  let rooms: PublicRoom[] | null | undefined = undefined;

  const tiles = order.map((def, i) => {
    const video = h('video', { cls: 'tile3__clip' });
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = `previews/${def.id}.webm`;
    video.addEventListener('error', () => video.remove());
    const t = h('button', { cls: 'tile3', title: def.name, onclick: () => primary.focus() },
      h('span', { cls: 'tile3__art', style: { background: def.cover } }, h('span', { cls: 'tile3__icon', text: def.icon }), video),
      h('span', { cls: 'tile3__name', text: def.name }));
    t.addEventListener('focus', () => select(i));
    // Chosen from the 3D scene, where the tiles are not on screen and cannot take the focus.
    t.addEventListener('pick', () => select(i));
    t.addEventListener('mouseenter', () => t.focus({ preventScroll: true }));
    return t;
  });
  const strip = h('div', { cls: 'bp__strip' }, ...tiles);

  const kicker = h('div', { cls: 'bp__kicker' });
  const title = h('h1', { cls: 'bp__title' });
  const blurb = h('p', { cls: 'bp__blurb' });
  const stats = h('div', { cls: 'bp__stats' });
  const roomsBox = h('div', { cls: 'bp__rooms' });
  const current = () => order[sel];
  // One play button; how to play is a single switch next to it (not three buttons).
  type Mode = 'solo' | 'friends' | 'public';
  const MODES: [Mode, string, string][] = [['solo', '🤖', 'Chơi với máy'], ['friends', '🔒', 'Phòng riêng, gửi mã cho bạn'], ['public', '🌐', 'Phòng công khai, ai cũng thấy']];
  let mode: Mode = 'friends';
  const modeBtns = MODES.map(([m, icon, tip]) => h('button', { cls: `bp__mode${m === mode ? ' bp__mode--on' : ''}`, text: icon, title: tip, onclick: () => setMode(m) }));
  const setMode = (m: Mode) => {
    mode = m;
    modeBtns.forEach((b, k) => b.classList.toggle('bp__mode--on', MODES[k][0] === m));
  };
  // An online room with no server would sit on "reconnecting" for ever: ask once more, and say so if there is no answer.
  const play = async () => {
    const game = current().id;
    if (mode === 'solo') return ctx.choose({ kind: 'solo', game });
    if (rooms === null) {
      const again = await ctx.rooms();
      if (again === null) return ctx.toast('Chưa nối được máy chủ. Hãy chạy máy chủ, hoặc chọn 🤖 để chơi với máy.');
    }
    ctx.choose({ kind: 'create', game, isPublic: mode === 'public' });
  };
  const primary = h('button', { cls: 'btn btn--go bp__play', text: '▶  Chơi', onclick: () => void play() });
  const actions = h('div', { cls: 'bp__actions' }, primary, h('div', { cls: 'bp__modes' }, ...modeBtns));

  const fillRooms = () => {
    const note = roomsNote(rooms, current().id);
    roomsBox.replaceChildren(...(note.open.length ? [h('div', { cls: 'bp__open bp__open--live', text: note.text })] : rooms === null ? [h('div', { cls: 'bp__open bp__open--off', text: note.text })] : []), ...note.open.slice(0, 3).map((r) => h('button', { cls: 'bp__room', disabled: r.players >= r.max, onclick: () => ctx.choose({ kind: 'join', code: r.code }) }, h('span', { text: `${r.host || r.code}${r.inRound ? ' · đang chơi' : ''}` }), h('b', { text: r.players >= r.max ? 'Đầy' : `${r.players}/${r.max} · Vào` }))));
  };
  const select = (i: number) => {
    sel = i;
    const def = current();
    tiles.forEach((t, k) => {
      t.classList.toggle('tile3--on', k === i);
      const clip = t.querySelector('video');
      if (clip) {
        if (k === i) void Promise.resolve(clip.play()).catch(() => {});
        else clip.pause();
      }
    });
    kicker.replaceChildren(h('span', { cls: 'chip', text: def.tag }), h('span', { cls: 'chip', text: [def.online ? 'Online' : '', def.offline ? 'Với máy' : ''].filter(Boolean).join(' · ') }));
    title.textContent = def.name;
    blurb.textContent = def.blurb;
    stats.replaceChildren(stat('👥', 'Số người', `${def.minPlayers}–${def.maxPlayers}`), stat('⏱', 'Một ván', def.duration), stat('🎯', 'Mẹo', def.hint));
    fillRooms();
    ctx.backdrop(def.id);
    // Restart the arrival animation of the text.
    for (const e of [title, blurb, stats]) {
      e.classList.remove('bp--swap');
      void e.offsetWidth;
      e.classList.add('bp--swap');
    }
  };
  select(0);
  void ctx.rooms().then((r) => {
    rooms = r;
    if (strip.isConnected) fillRooms();
  });

  const page = h('div', { cls: 'bp', data: { nav: 'deck' } }, strip, h('div', { cls: 'bp__info' }, kicker, title, blurb, stats, roomsBox), actions);
  // The 3D looks hide the row of tiles: there left and right go through the games themselves, in the order the portals
  // stand, and down leads from the play button to the switch next to it.
  page.addEventListener('navmove', (e) => {
    if (getComputedStyle(strip).display !== 'none') return;
    const dir = (e as CustomEvent<Dir>).detail;
    const at = document.activeElement;
    const onMode = modeBtns.some((b) => b === at);
    const onPage = at === primary || at === document.body || at === null;
    if (dir === 'down' && onPage) (modeBtns.find((b) => b.classList.contains('bp__mode--on')) ?? modeBtns[0]).focus();
    else if ((dir === 'left' || dir === 'right') && !onMode && onPage) {
      const k = GAMES.indexOf(current()) + (dir === 'right' ? 1 : -1);
      select(order.indexOf(GAMES[(k + GAMES.length) % GAMES.length]));
      primary.focus({ preventScroll: true });
    } else return;
    e.preventDefault();
  });
  return page;
}

export function joinPage(ctx: LauncherCtx): HTMLElement {
  return h('div', { cls: 'page' }, h('h1', { cls: 'page__title', text: 'Vào phòng' }), h('p', { cls: 'muted', text: 'Nhập mã phòng bạn bè gửi (3 đến 8 chữ hoặc số).' }), h('div', { cls: 'card' }, joinBox(ctx)));
}

export function friendsPage(ctx: LauncherCtx): HTMLElement {
  const r = ctx.store.recent;
  return h(
    'div',
    { cls: 'page' },
    h('h1', { cls: 'page__title', text: 'Bạn bè' }),
    h('p', { cls: 'muted', text: 'Chưa có tài khoản: danh sách này là những người bạn đã chơi cùng, lưu ngay trên máy này.' }),
    h('div', { cls: 'card' }, ...(r.length ? r.map((x) => h('div', { cls: 'friend' }, avatar(x.name, -1, 38), h('span', { cls: 'friend__name', text: x.name }), h('span', { cls: 'friend__sub', text: `${x.met} lần chơi chung · ${ago(x.lastSeen, ctx.now())}` }))) : [h('div', { cls: 'empty', text: 'Chưa có ai. Vào một phòng cùng bạn bè là họ sẽ hiện ở đây.' })])),
  );
}

const QUALITY_LABEL: Record<Quality, string> = { low: 'Thấp (nhanh nhất)', normal: 'Vừa', high: 'Cao (nét nhất)' };

export function settingsPage(ctx: LauncherCtx): HTMLElement {
  const s = ctx.store.settings;
  const seg = (q: Quality) => h('button', { cls: `seg${s.quality === q ? ' seg--on' : ''}`, text: QUALITY_LABEL[q], onclick: () => { ctx.store.setSettings({ quality: q }); ctx.changed(); ctx.go({ page: 'settings' }); ctx.toast('Độ nét áp dụng khi vào trận mới'); } });
  const fps = h('button', { cls: `toggle${s.showFps ? ' toggle--on' : ''}`, onclick: () => { ctx.store.setSettings({ showFps: !s.showFps }); ctx.changed(); ctx.go({ page: 'settings' }); } }, h('span', { cls: 'toggle__knob' }));
  const LOOK_LABEL: Record<Look, string> = { stage: 'Sân khấu 3D', plaza: 'Quảng trường' };
  const look = (l: Look) => h('button', { cls: `seg${s.look === l ? ' seg--on' : ''}`, text: LOOK_LABEL[l], onclick: () => { ctx.store.setSettings({ look: l }); ctx.changed(); document.body.dataset.look = l; location.reload(); } });
  const snd = h('button', { cls: `toggle${s.sound ? ' toggle--on' : ''}`, onclick: () => { ctx.store.setSettings({ sound: !s.sound }); ctx.changed(); ctx.go({ page: 'settings' }); } }, h('span', { cls: 'toggle__knob' }));
  const key = (k: string, d: string) => h('div', { cls: 'keyrow' }, h('kbd', { text: k }), h('span', { text: d }));
  return h(
    'div',
    { cls: 'page' },
    h('h1', { cls: 'page__title', text: 'Cài đặt' }),
    sectionTitle('Giao diện'),
    h('div', { cls: 'card' },
      h('div', { cls: 'setting' }, h('div', {}, h('b', { text: 'Kiểu màn hình chính' }), h('div', { cls: 'muted', text: 'Quảng trường: đảo nổi, đi bean vào cổng game (WASD). Sân khấu 3D: một cảnh 3D lớn của game đang chọn. Đổi kiểu thì tải lại trang.' })), h('div', { cls: 'segs' }, look('plaza'), look('stage'))),
      h('div', { cls: 'setting' }, h('div', {}, h('b', { text: 'Âm thanh giao diện' }), h('div', { cls: 'muted', text: 'Tiếng khi chuyển ô và bấm nút.' })), snd)),
    sectionTitle('Đồ hoạ'),
    h('div', { cls: 'card' },
      h('div', { cls: 'setting' }, h('div', {}, h('b', { text: 'Độ nét' }), h('div', { cls: 'muted', text: `Giới hạn tỉ lệ điểm ảnh ${QUALITY_PIXEL_CAP[s.quality]}×. Cố định, game không tự hạ.` })), h('div', { cls: 'segs' }, seg('low'), seg('normal'), seg('high'))),
      h('div', { cls: 'setting' }, h('div', {}, h('b', { text: 'Hiện fps và ping' }), h('div', { cls: 'muted', text: 'Ở góc trên khi đang chơi.' })), fps)),
    sectionTitle('Điều khiển'),
    h('div', { cls: 'card' }, key('W A S D / ← ↑ ↓ →', 'Chạy'), key('Space', 'Đẩy, sút bóng'), key('Enter / R', 'Sẵn sàng, chơi lại'), key(`1 – ${GAMES.length}`, 'Chọn trò trong phòng (chủ phòng)'), key('Esc', 'Menu tạm dừng')),
  );
}

export function profilePage(ctx: LauncherCtx): HTMLElement {
  const p = ctx.store.profile;
  const nameIn = h('input', { cls: 'input', value: p.name, placeholder: 'Tên hiển thị', maxLength: 16 });
  const prev = h('div', { cls: 'profile__preview' });
  const draw = () => prev.replaceChildren(avatar(nameIn.value || '?', ctx.store.profile.color, 84));
  const swatches = h('div', { cls: 'swatches' });
  const paintSwatches = () => {
    swatches.replaceChildren(
      h('button', { cls: `swatch swatch--auto${ctx.store.profile.color === -1 ? ' swatch--on' : ''}`, title: 'Tự động theo phòng', text: 'A', onclick: () => pick(-1) }),
      ...BEAN_HEX.map((hex, i) => h('button', { cls: `swatch${ctx.store.profile.color === i ? ' swatch--on' : ''}`, style: { background: hex }, title: `Màu ${i + 1}`, onclick: () => pick(i) })),
    );
  };
  const pick = (i: number) => {
    ctx.store.setProfile({ color: i });
    ctx.changed();
    paintSwatches();
    draw();
  };
  const save = () => {
    ctx.store.setProfile({ name: nameIn.value });
    ctx.changed();
    draw();
  };
  nameIn.addEventListener('input', save);
  nameIn.addEventListener('keydown', keepTyping);
  draw();
  paintSwatches();
  return h(
    'div',
    { cls: 'page' },
    h('h1', { cls: 'page__title', text: 'Hồ sơ' }),
    h('div', { cls: 'card profile' }, prev, h('div', { cls: 'profile__form' }, h('label', { cls: 'field' }, h('span', { cls: 'field__label', text: 'Tên của bạn' }), nameIn), h('div', { cls: 'field__label', text: 'Màu bean' }), swatches, h('p', { cls: 'muted', text: 'Màu "A" để phòng tự chia màu. Nếu trùng màu người vào trước, phòng sẽ đổi màu của bạn.' }))),
  );
}
