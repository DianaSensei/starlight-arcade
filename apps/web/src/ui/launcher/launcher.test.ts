import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES } from '../../games';
import { History, type MatchRecord } from '../../history';
import { LauncherStore } from '../../store';
import { moveFocus, pickNext } from '../nav';
import type { LaunchChoice, PublicRoom } from './ctx';
import { showLauncher } from './shell';

const played: string[] = [];
HTMLMediaElement.prototype.play = function () {
  played.push(this.src);
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = () => {};

const NOW = 1_000_000_000;
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const room = (o: Partial<PublicRoom> = {}): PublicRoom => ({ code: 'ABC12', game: 'stars', players: 2, max: 8, inRound: false, host: 'Lan', ...o });
const match = (o: Partial<MatchRecord> = {}): MatchRecord => ({
  at: NOW - 120_000, game: 'stars', company: 'friends', place: 1, won: true, title: 'Bạn thắng!', score: 9, value: '9 sao', seconds: 60, kos: 2, falls: 1, cup: '',
  players: [{ name: 'An', color: 0, team: -1, place: 1, value: '9 sao', note: '', me: true }, { name: 'Bo', color: 1, team: -1, place: 2, value: '4 sao', note: 'rơi 3 lần', me: false }],
  awards: [{ title: 'Vua đẩy', name: 'An', note: 'Đẩy rơi 2 người' }], ...o,
});

interface Open {
  name?: string;
  invite?: string;
  rooms?: () => Promise<PublicRoom[] | null>;
  store?: LauncherStore;
  history?: History;
  last?: string;
}
function open(o: Open = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const store = o.store ?? new LauncherStore(memory());
  if (o.last) store.setLastGame(o.last as (typeof GAMES)[number]['id']);
  if (o.name !== undefined) store.setProfile({ name: o.name });
  const history = o.history ?? new History(memory());
  let result: LaunchChoice | null = null;
  const toasts: string[] = [];
  const focused: string[] = [];
  void showLauncher(root, {
    store, history, inviteCode: o.invite ?? '', rooms: o.rooms ?? (() => Promise.resolve([])), toast: (t) => toasts.push(t), now: () => NOW, onFocus: (g) => focused.push(g),
  }).then((c) => (result = c));
  const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
  const one = (sel: string) => all(sel)[0];
  const press = (label: string) => all('button').find((b) => b.textContent?.includes(label) || b.title.includes(label))!.click();
  return { root, store, history, result: () => result, toasts, focused, all, one, press, title: () => one('.home__title').textContent };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  document.body.replaceChildren();
  played.length = 0;
});

describe('home', () => {
  it('has a row with all the games, and a card for the one in focus with a single way to start', () => {
    const l = open({ name: 'An' });
    expect(l.all('.gtile').length).toBe(GAMES.length);
    expect(l.all('.gtile--on').length).toBe(1);
    expect(l.one('.home__card').textContent).toContain(GAMES[0].blurb);
    expect(l.all('.home__modes .seg').length).toBe(3);
    expect(l.all('.home__play').length).toBe(1);
    expect(played.at(-1)).toContain(`previews/${GAMES[0].id}.webm`);
    expect(document.activeElement).toBe(l.one('.gtile--on'));
    expect(l.one('.hints').textContent).toContain('Enter');
  });

  it('opens with the last game played; focusing another tile brings that one forward, in 3D too', () => {
    const l = open({ name: 'An', last: 'sweep' });
    expect(l.title()).toBe('Thanh quét');
    l.all('.gtile').find((t) => t.title === 'Tranh sao')!.dispatchEvent(new FocusEvent('focus'));
    expect(l.title()).toBe('Tranh sao');
    expect(l.focused).toEqual(['sweep', 'stars']);
    // Walked up to a portal.
    l.all('.gtile').find((t) => t.title === 'Đá bóng đội')!.dispatchEvent(new Event('pick'));
    expect(l.title()).toBe('Đá bóng đội');
  });

  it('a click on another game only brings it forward; Enter, or a second click, starts it', async () => {
    const l = open({ name: 'An', last: 'stars' });
    const tile = l.all('.gtile').find((t) => t.title === 'Bom nóng')!;
    const click = () => {
      tile.dispatchEvent(new Event('pointerdown'));
      tile.focus();
      tile.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    };
    click();
    await flush();
    expect(l.title()).toBe('Bom nóng');
    expect(l.result()).toBeNull();
    click();
    await flush();
    expect(l.result()).toMatchObject({ game: 'bomb' });

    const m = open({ name: 'An', last: 'stars' });
    m.one('.gtile--on').dispatchEvent(new MouseEvent('click', { detail: 0 }));
    await flush();
    expect(m.result()).toMatchObject({ game: 'stars' });
  });

  it('starts a private room, a public one, or a game alone', async () => {
    const start = async (mode: string | null) => {
      const l = open({ name: 'An', last: 'sweep' });
      if (mode) l.press(mode);
      expect(l.result()).toBeNull(); // choosing a mode starts nothing
      l.one('.home__play').click();
      await flush();
      expect(l.root.querySelector('.launcher')).toBeNull();
      expect(l.store.lastGame).toBe('sweep');
      return l.result();
    };
    expect(await start(null)).toEqual({ kind: 'create', game: 'sweep', isPublic: false });
    expect(await start('Công khai')).toEqual({ kind: 'create', game: 'sweep', isPublic: true });
    expect(await start('Với máy')).toEqual({ kind: 'solo', game: 'sweep' });
  });

  it('shows the open rooms of the game in focus, marks full ones, and joins one', async () => {
    const list = [room(), room({ code: 'FULL1', players: 8 }), room({ code: 'SWP11', game: 'sweep', host: 'Mi' })];
    const l = open({ name: 'An', last: 'stars', rooms: () => Promise.resolve(list) });
    await flush();
    const rows = l.all('.home__room') as HTMLButtonElement[];
    expect(rows.map((r) => r.textContent)).toEqual(['Phòng của Lan2/8', 'Phòng của LanĐầy']);
    expect(rows[1].disabled).toBe(true);
    rows[0].click();
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'ABC12' });
  });

  it('without a server: says so, asks once more, and still plays against the computer', async () => {
    const rooms = vi.fn(() => Promise.resolve(null));
    const l = open({ name: 'An', rooms });
    await flush();
    expect(l.one('.home__offline').textContent).toContain('Chưa nối được máy chủ');
    l.one('.home__play').click();
    await flush();
    expect(rooms).toHaveBeenCalledTimes(2);
    expect(l.result()).toBeNull();
    expect(l.toasts.join()).toContain('Với máy');
    l.press('Với máy');
    l.one('.home__play').click();
    await flush();
    expect(l.result()).toMatchObject({ kind: 'solo' });
  });

  it('up from the games goes to the play button, and down again to the game', () => {
    const l = open({ name: 'An', last: 'stars' });
    const layer = l.one('.launcher');
    moveFocus(layer, 'up');
    expect(document.activeElement).toBe(l.one('.home__play'));
    moveFocus(layer, 'down');
    expect(document.activeElement).toBe(l.one('.gtile--on'));
  });

  it('lists the last two rounds, which open the history; the best score stands with the facts', () => {
    const history = new History(memory());
    for (let k = 0; k < 4; k++) history.add(match({ at: NOW - k * 1000, title: `Ván ${k}`, score: k }));
    const l = open({ name: 'An', last: 'stars', history });
    expect(l.all('.home__past').map((p) => p.querySelector('b')!.textContent)).toEqual(['Ván 3', 'Ván 2']);
    expect(l.one('.home__facts').textContent).toContain('Kỷ lục 3 sao');
    l.one('.home__recent').click();
    expect(l.one('.sheet__panel').dataset.sheet).toBe('profile');
    expect(open({ name: 'An' }).one('.home__recent')).toBeUndefined();
  });

  it('offers a shared link first', async () => {
    const l = open({ name: 'An', invite: 'K7P2M' });
    expect(l.one('.invite').textContent).toContain('K7P2M');
    l.press('Vào ngay');
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'K7P2M' });
  });
});

describe('panels', () => {
  it('the first visit asks for a name, and nothing starts without one', async () => {
    const l = open();
    expect(l.one('.profile--new')).toBeDefined();
    expect(l.one('.profile__log')).toBeUndefined();
    l.press('Xong');
    expect(l.toasts.join()).toContain('đặt tên');
    l.one('.sheet__close').click();
    l.one('.home__play').click();
    await flush();
    expect(l.result()).toBeNull();
    expect(l.one('.sheet').style.display).toBe('');
    const input = l.one('.who input') as HTMLInputElement;
    input.value = 'An';
    input.dispatchEvent(new Event('input'));
    // Enter in the field closes the panel, and must not go on to press the game that takes the focus.
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(l.one('.sheet').style.display).toBe('none');
    expect(l.one('.topbar__name').textContent).toBe('An');
  });

  it('joins by code (normalised), and refuses a bad one', async () => {
    const l = open({ name: 'An' });
    l.press('Nhập mã');
    const input = l.one('.joinbox input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    input.value = '!!';
    l.one('.joinbox button').click();
    expect(l.toasts.join()).toContain('Mã phòng gồm');
    input.value = 'k7-p2m';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'K7P2M' });
  });

  it('keeps the name, the colour and the settings, and the focus on what was changed', () => {
    const l = open({ name: 'An' });
    l.one('.topbar__me').click();
    const input = l.one('.who input') as HTMLInputElement;
    input.value = 'Anh';
    input.dispatchEvent(new Event('input'));
    l.all('.swatch')[2].click();
    expect(l.store.profile).toEqual({ name: 'Anh', color: 2 });
    expect(document.activeElement).toBe(l.one('.swatch--on'));
    l.press('Màu nào cũng được');
    expect(l.store.profile.color).toBe(-1);
    l.press('Cài đặt');
    const high = l.all('.sheet .seg').find((b) => b.textContent === 'Cao')!;
    high.focus();
    high.click();
    expect(l.store.settings.quality).toBe('high');
    expect((document.activeElement as HTMLElement).textContent).toBe('Cao');
    l.all('.toggle')[0].click();
    expect(l.store.settings.sound).toBe(false);
  });

  it('lists the people played with, and closes from the cross or beside the panel', () => {
    const l = open({ name: 'An' });
    l.press('Bạn bè');
    expect(l.one('.empty').textContent).toContain('Chưa có ai');
    l.one('.sheet__close').click();
    expect(l.one('.sheet').style.display).toBe('none');
    l.store.meet([{ name: 'Bo', color: 3 }, { name: 'An', color: 0 }], NOW - 120_000);
    l.press('Bạn bè');
    expect(l.all('.friend').map((f) => f.textContent)).toEqual(['Bo1 lần · 2 phút trước']); // the player themself is not a friend
    l.one('.sheet').click();
    expect(l.one('.sheet').style.display).toBe('none');
  });
});

describe('the history page', () => {
  const kept = () => {
    const history = new History(memory());
    history.add(match({ company: 'bots', game: 'collapse', place: 2, won: false, title: 'Hạng 2/2', score: null, value: 'Trụ 40 giây', seconds: 71 }));
    history.add(match({ game: 'soccer', won: false, place: 1, title: 'Hoà', players: [0, 1].map((t) => ({ name: `T${t}`, color: t, team: t, place: 1, value: '1 bàn', note: '', me: t === 0 })) }));
    history.add(match({ cup: 'Vòng 2/3' }));
    return history;
  };

  it('lists every round, the newest first, and opens one to its ranking', () => {
    const l = open({ name: 'An', history: kept() });
    l.one('.topbar__me').click();
    expect(l.all('.past__place').map((p) => p.textContent)).toEqual(['Thắng', 'Hoà', '2/2']);
    expect(l.all('.past__when')[0].textContent).toContain('Vòng 2/3');
    const what = l.all('.past__what').map((w) => w.querySelector('.soft')!.textContent);
    expect(what[0]).toBe('9 sao · đẩy rơi 2 · rơi 1 lần · 1:00');
    expect(what[2]).toBe('Trụ 40 giây · đẩy rơi 2 · 1:11'); // being put out is no news in a survival game
    const head = l.one('.past__head');
    head.click();
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(l.all('.past .rank').length).toBe(2);
    expect(l.one('.past__awards').textContent).toContain('Vua đẩy: An');
    head.click();
    expect(l.one('.past__detail').style.display).toBe('none');
  });

  it('the filters change the list and the numbers together', () => {
    const l = open({ name: 'An', history: kept() });
    l.one('.topbar__me').click();
    const rounds = () => l.one('.numbers__row b').textContent;
    expect(rounds()).toBe('3');
    l.all('.profile__log .seg').find((b) => b.textContent === 'Với máy')!.click();
    expect(rounds()).toBe('1');
    expect(l.all('.past').length).toBe(1);
    expect(document.activeElement?.textContent).toBe('Với máy');
  });

  it('says so when there is nothing yet, and when this browser keeps nothing', () => {
    const l = open({ name: 'An' });
    l.one('.topbar__me').click();
    expect(l.one('.profile__log').textContent).toContain('Chưa có trận nào');
    const m = open({ name: 'An', history: new History(null) });
    m.one('.topbar__me').click();
    expect(m.one('.profile__log').textContent).toContain('không cho lưu');
  });
});

describe('moving the focus', () => {
  const box = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h });
  it('goes to the nearest thing in the direction, preferring what is straight ahead', () => {
    // a row of three tiles, and two buttons below the first and the last
    const boxes = [box(0, 0), box(150, 0), box(300, 0), box(0, 200), box(300, 200)];
    expect(pickNext(boxes, 0, 'right')).toBe(1);
    expect(pickNext(boxes, 1, 'right')).toBe(2);
    expect(pickNext(boxes, 2, 'left')).toBe(1);
    expect(pickNext(boxes, 0, 'down')).toBe(3);
    expect(pickNext(boxes, 2, 'down')).toBe(4);
    expect(pickNext(boxes, 1, 'down')).toBe(3); // nothing straight below: the nearest
    expect(pickNext(boxes, 3, 'up')).toBe(0);
  });
  it('stays put at an edge', () => {
    const boxes = [box(0, 0), box(150, 0)];
    expect(pickNext(boxes, 0, 'left')).toBe(-1);
    expect(pickNext(boxes, 1, 'right')).toBe(-1);
    expect(pickNext(boxes, 0, 'up')).toBe(-1);
  });
});
