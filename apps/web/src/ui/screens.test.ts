import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES } from '../games';
import type { HubState, HudState, Playable, PlayerRow, ResultsState, Screen } from '../playable';
import { HubScreen } from './hubScreen';
import { HudScreen } from './hudScreen';
import { showLauncher } from './launcher/shell';
import type { LaunchChoice, PublicRoom } from './launcher/ctx';
import { LauncherStore } from '../store';
import { moveFocus, pickNext } from './nav';
import { PauseMenu } from './pauseMenu';
import { ResultsScreen } from './resultsScreen';
import { UiRoot } from './root';
import { Toasts } from './toasts';

const player = (o: Partial<PlayerRow> = {}): PlayerRow => ({ id: 'a', name: 'An', ready: false, host: false, spectator: false, away: false, mine: false, bot: false, colorIndex: 0, pts: 0, ...o });

const hubState = (o: Partial<HubState> = {}): HubState => ({
  mode: 'online', roomCode: 'K7P2M', inviteLink: 'http://x/?room=K7P2M', status: 'online', pingMs: 40,
  players: [player({ mine: true, host: true }), player({ id: 'b', name: 'Bo', ready: true, colorIndex: 1 })],
  maxPlayers: 8, selected: 'collapse', canPick: true, meReady: false, canReady: true, readyCount: 1, needCount: 2, readyLabel: 'Sẵn sàng', cup: { done: 0, total: 0, canSet: true }, ...o,
});

const hudState = (o: Partial<HudState> = {}): HudState => ({
  game: 'stars', phase: 'playing', countdown: 0, title: 'Còn lại 30 s', boardTitle: 'Sao',
  board: [{ name: 'An', value: '3', mine: true, out: false }, { name: 'Bo', value: '1', mine: false, out: true }],
  banner: '', shoveReady: 0.5, dashReady: 1, event: { kind: 0, frac: 0, dir: 0 }, mapName: 'Đảo tròn · Sàn băng', hint: 'nhặt sao', status: 'online', pingMs: null, spectating: false, ...o,
});

const resultsState = (o: Partial<ResultsState> = {}): ResultsState => ({
  game: 'collapse', title: 'Bạn thắng!', subtitle: '', canAgain: false, canContinue: true, cup: null,
  rows: [{ place: 1, name: 'An', value: '45 s', mine: true, color: 0, ratio: 1 }, { place: 2, name: 'Bo', value: '30 s', mine: false, color: 1, ratio: 0.5 }], ...o,
});

function fake(over: Partial<Playable> & { screen?: Screen } = {}) {
  const calls: string[] = [];
  const g = {
    generation: 0, game: 'collapse', stars: [], roundTick: 0, screen: 'hub', tiles: [], bodies: [],
    update: () => {}, takeEvents: () => [], takeNotices: () => [],
    hub: () => hubState(), hud: () => hudState(), results: () => resultsState(),
    pick: (id: string) => void calls.push(`pick:${id}`),
    ready: () => void calls.push('ready'), again: () => void calls.push('again'),
    toHub: () => void calls.push('toHub'), leave: () => void calls.push('leave'),
    ...over,
  } as unknown as Playable;
  return { g, calls };
}

const buttons = (el: HTMLElement) => [...el.querySelectorAll('button')];
/** A button by its label, or by its tooltip (the icon buttons have no text). */
const byText = (el: HTMLElement, t: string) => buttons(el).find((b) => b.textContent?.includes(t)) ?? buttons(el).find((b) => b.title.includes(t));

const played: boolean[] = [];
HTMLMediaElement.prototype.play = function () {
  played.push(true);
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = () => {};

beforeEach(() => {
  document.body.replaceChildren();
  played.length = 0;
});

describe('HubScreen', () => {
  it('shows the room code, the players and their tags', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState({ players: [player({ mine: true, host: true }), player({ id: 'b', name: 'Bo', bot: true }), player({ id: 'c', name: 'Cy', spectator: true }), player({ id: 'd', name: 'Di', away: true })] }));
    const text = s.el.textContent!;
    expect(text).toContain('K7P2M');
    for (const n of ['An', 'Bo', 'Cy', 'Di', '👑', '🤖', '👁', '⏳']) expect(text).toContain(n);
    expect(s.el.querySelectorAll('.slot:not(.slot--empty)').length).toBe(4); // Di is away but seated; Cy watches in his own row
    expect(s.el.querySelectorAll('.slot--empty').length).toBe(5);
  });

  it('a changing ping updates its text only: the buttons stay, and so does the keyboard focus', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    document.body.append(s.el);
    s.render(hubState({ pingMs: 40 }));
    const pick = byText(s.el, 'Tranh sao')!;
    pick.focus();
    s.render(hubState({ pingMs: 55 }));
    expect(byText(s.el, 'Tranh sao')).toBe(pick); // not rebuilt
    expect(document.activeElement).toBe(pick);
    expect(s.el.textContent).toContain('ping 55 ms');
    // A real change (someone readies up) rebuilds, and the focus returns to the same place.
    s.render(hubState({ pingMs: 55, readyCount: 2 }));
    expect(document.activeElement).toBe(byText(s.el, 'Tranh sao'));
    s.el.remove();
  });

  it('lets the host pick a game, and the others only look', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState());
    byText(s.el, 'Tranh sao')!.click();
    expect(calls).toEqual(['pick:stars']);
    byText(s.el, 'Sàn sụp')!.click(); // already chosen: no message
    expect(calls).toEqual(['pick:stars']);

    const other = fake();
    const s2 = new HubScreen(() => other.g, new Toasts());
    s2.render(hubState({ canPick: false }));
    byText(s2.el, 'Tranh sao')!.click();
    expect(other.calls).toEqual([]);
    expect(s2.el.textContent).toContain('Chủ phòng đang chọn');
  });

  it('presses ready, and disables the button when it cannot', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState());
    byText(s.el, 'Sẵn sàng')!.click();
    expect(calls).toEqual(['ready']);
    s.render(hubState({ canReady: false }));
    expect(byText(s.el, 'Sẵn sàng')!.disabled).toBe(true);
  });

  it('leaves, shows a connection problem, and keeps the DOM when nothing changed', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState({ status: 'reconnecting' }));
    expect(s.el.textContent).toContain('đang nối lại');
    byText(s.el, 'Rời phòng')!.click();
    expect(calls).toEqual(['leave']);
    const first = s.el.firstElementChild;
    s.render(hubState({ status: 'reconnecting' }));
    expect(s.el.firstElementChild).toBe(first);
  });

  it('copies the invite link', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    const toasts = new Toasts();
    const { g } = fake();
    const s = new HubScreen(() => g, toasts);
    s.render(hubState());
    byText(s.el, 'Chép link')!.click();
    await Promise.resolve();
    expect(write).toHaveBeenCalledWith('http://x/?room=K7P2M');
    expect(toasts.el.textContent).toContain('Đã chép');
  });

  it('local mode has no room code', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState({ mode: 'local', roomCode: null, inviteLink: null }));
    expect(s.el.textContent).not.toContain('Chép mã');
    expect(s.el.textContent).toContain('Về màn hình đầu');
  });
});

describe('HudScreen', () => {
  it('shows the top bar, scoreboard and shove bar', () => {
    const s = new HudScreen(() => {});
    s.render(hudState(), 60);
    expect(s.el.textContent).toContain('Tranh sao');
    expect(s.el.textContent).toContain('Còn lại 30 s');
    expect(s.el.querySelectorAll('.row-score').length).toBe(2);
    expect(s.el.querySelector('.row-score.me')).not.toBeNull();
    expect(s.el.querySelector('.row-score.out')).not.toBeNull();
    expect((s.el.querySelector('.hud__shovefill') as HTMLElement).style.width).toBe('50%');
    s.render(hudState({ shoveReady: 1 }), 60);
    expect(s.el.querySelector('.hud__shovefill.ready')).not.toBeNull();
  });

  it('names the event going on, with the wind direction, and hides it when none', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ event: { kind: 1, frac: 0.5, dir: 2 } }), 60);
    expect(s.el.querySelector<HTMLElement>('.hud__event')!.style.display).toBe('');
    expect(s.el.querySelector('.hud__event')!.textContent).toContain('Gió thổi');
    s.render(hudState({ event: { kind: 0, frac: 0, dir: 0 } }), 60);
    expect(s.el.querySelector<HTMLElement>('.hud__event')!.style.display).toBe('none');
  });

  it('counts down with a big number and hides the scoreboard', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ phase: 'countdown', countdown: 2.4 }), 60);
    expect(s.el.querySelector('.hud__count')!.textContent).toBe('3');
    s.render(hudState({ phase: 'countdown', countdown: 0.2 }), 60);
    expect(s.el.querySelector('.hud__count')!.textContent).toBe('1');
    expect((s.el.querySelector('.hud__board') as HTMLElement).style.display).toBe('none');
    s.render(hudState(), 60);
    expect(s.el.querySelector('.hud__count')!.textContent).toBe('');
  });

  it('shows a banner and a connection warning, and opens the menu', () => {
    const open = vi.fn();
    const s = new HudScreen(open);
    s.render(hudState({ banner: 'Bạn đã rơi', status: 'reconnecting', pingMs: 80 }), 30);
    expect(s.el.querySelector('.hud__banner')!.textContent).toBe('Bạn đã rơi');
    expect(s.el.querySelector('.hud__net')!.textContent).toContain('mất kết nối');
    expect(s.el.querySelector('.hud__net')!.textContent).toContain('80');
    (s.el.querySelector('.hud__menu') as HTMLElement).click();
    expect(open).toHaveBeenCalled();
  });
});

describe('ResultsScreen', () => {
  it('shows the title and the ranking, with one button to move on online', () => {
    const { g, calls } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState());
    expect(s.el.textContent).toContain('Bạn thắng!');
    expect(s.el.querySelectorAll('.rs__row').length).toBe(2);
    expect(s.el.querySelector('.rs__row--1')!.textContent).toContain('An');
    expect(s.el.querySelector('.rs__row--me')).not.toBeNull();
    expect(buttons(s.el).length).toBe(1);
    byText(s.el, 'Tiếp tục')!.click();
    expect(calls).toEqual(['toHub']);
  });

  it('with many players: the top five, a gap, and this player\'s own row', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ place: n, name: `P${n}`, value: `${n}`, mine: n === 7, color: n, ratio: 1 - n / 9 }));
    s.render(resultsState({ rows }));
    expect(s.el.querySelectorAll('.rs__row').length).toBe(6);
    expect(s.el.querySelectorAll('.rs__gap').length).toBe(1);
    expect(s.el.querySelector('.rs__row--me')!.textContent).toContain('P7');
    // Few enough players: everyone is shown.
    s.render(resultsState({ rows: rows.slice(0, 6) }));
    expect(s.el.querySelectorAll('.rs__row').length).toBe(6);
    expect(s.el.querySelectorAll('.rs__gap').length).toBe(0);
  });

  it('is left alone while nothing changes, and rebuilt when something does', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState());
    const card = s.el.querySelector('.rs');
    s.render(resultsState());
    expect(s.el.querySelector('.rs')).toBe(card);
    s.render(resultsState({ title: 'Khác' }));
    expect(s.el.querySelector('.rs')).not.toBe(card);
  });

  it('local results offer play again and back to the hub', () => {
    const { g, calls } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState({ canAgain: true, canContinue: false }));
    byText(s.el, 'Chơi lại')!.click();
    byText(s.el, 'Về sảnh')!.click();
    expect(calls).toEqual(['again', 'toHub']);
  });
});

describe('PauseMenu', () => {
  it('opens, closes and leaves', () => {
    const leave = vi.fn();
    const p = new PauseMenu(leave, () => 'Rời phòng');
    expect(p.isOpen).toBe(false);
    p.toggle();
    expect(p.isOpen).toBe(true);
    expect(p.el.style.display).toBe('');
    byText(p.el, 'Rời phòng')!.click();
    expect(leave).toHaveBeenCalled();
    byText(p.el, 'Tiếp tục')!.click();
    expect(p.isOpen).toBe(false);
    expect(p.el.style.display).toBe('none');
  });
});

describe('Toasts', () => {
  it('shows at most four and removes them after a while', () => {
    vi.useFakeTimers();
    const t = new Toasts();
    for (let i = 0; i < 6; i++) t.show(`m${i}`, 1000);
    expect(t.el.children.length).toBe(4);
    expect(t.el.textContent).toContain('m5');
    expect(t.el.textContent).not.toContain('m0');
    vi.advanceTimersByTime(1001);
    expect(t.el.children.length).toBe(0);
    vi.useRealTimers();
  });
});

describe('UiRoot', () => {
  it('shows only the screen of the game, and turns notices into toasts', () => {
    const root = document.createElement('div');
    document.body.append(root);
    let screen: Screen = 'hub';
    let notices = ['An vào phòng'];
    const { g } = fake({ takeNotices: () => notices.splice(0) });
    Object.defineProperty(g, 'screen', { get: () => screen });
    const ui = new UiRoot(root);
    ui.attach(g);
    ui.update(60);
    const shown = () => [...root.querySelectorAll<HTMLElement>('.screen')].filter((e) => e.style.display !== 'none').map((e) => e.className.replace('screen ', ''));
    expect(shown()).toEqual(['lobby']);
    expect(root.querySelector('.toast')!.textContent).toBe('An vào phòng');
    screen = 'playing';
    ui.update(60);
    expect(shown()).toEqual(['hud']);
    ui.toggleMenu();
    expect(ui.paused).toBe(true);
    screen = 'results';
    ui.update(60);
    expect(shown()).toEqual(['results']);
    expect(ui.paused).toBe(false); // the menu closes when the round ends
    ui.toggleMenu(); // not in a round: nothing
    expect(ui.paused).toBe(false);
    notices = [];
  });
});

describe('launcher', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  const room = (o: Partial<PublicRoom> = {}): PublicRoom => ({ code: 'ABC12', game: 'stars', players: 2, max: 8, inRound: false, host: 'Lan', ...o });
  const open = (o: { name?: string; invite?: string; rooms?: PublicRoom[] | null; store?: LauncherStore } = {}) => {
    const root = document.createElement('div');
    document.body.append(root);
    const store = o.store ?? new LauncherStore(memory());
    if (o.name !== undefined) store.setProfile({ name: o.name });
    let result: LaunchChoice | null = null;
    const toasts: string[] = [];
    void showLauncher(root, { store, inviteCode: o.invite ?? '', rooms: () => Promise.resolve(o.rooms === undefined ? [] : o.rooms), toast: (t) => toasts.push(t), now: () => 1_000_000 }).then((c) => (result = c));
    return { root, store, result: () => result, toasts };
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const nav = (root: HTMLElement, label: string) => byText(root, label)!.click();

  const title = (root: HTMLElement) => root.querySelector('.bp__title')!.textContent;
  const tiles = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.tile3')];

  it('is a row of big tiles with the game in focus described under it', () => {
    const l = open({ name: 'An' });
    expect(tiles(l.root).length).toBe(GAMES.length);
    expect(tiles(l.root).filter((t) => t.classList.contains('tile3--on')).length).toBe(1);
    for (const t of ['Số người', 'Một ván', 'Online', 'Với máy', 'Chơi']) expect(l.root.textContent).toContain(t);
    expect(l.root.querySelectorAll('.bp__mode').length).toBe(3); // one play button, one switch: no duplicate buttons
    expect(l.root.querySelectorAll('video').length).toBeGreaterThan(0);
    expect(played.length).toBeGreaterThan(0); // the focused game plays its clip
    expect(l.root.querySelector('.hints')!.textContent).toContain('Enter');
  });

  it('focusing a tile selects its game: text, rooms and the picture behind follow', () => {
    const l = open({ name: 'An' });
    const first = title(l.root);
    const other = tiles(l.root).find((t) => !t.classList.contains('tile3--on'))!;
    other.dispatchEvent(new FocusEvent('focus'));
    expect(title(l.root)).not.toBe(first);
    expect(title(l.root)).toBe(other.title);
    expect(other.classList.contains('tile3--on')).toBe(true);
    const on = [...l.root.querySelectorAll('.backdrop__layer--on')];
    expect(on.length).toBe(1);
  });

  it('a 3D look hides the tiles: left and right still go through all games, a portal picks its own, and that one starts', async () => {
    const store = new LauncherStore(memory());
    store.setLastGame('sweep');
    const l = open({ name: 'An', store });
    const strip = l.root.querySelector<HTMLElement>('.bp__strip')!;
    strip.style.display = 'none';
    const launcher = l.root.querySelector<HTMLElement>('.launcher')!;
    (document.activeElement as HTMLElement | null)?.blur();
    // In the order the portals stand, wherever it starts.
    const seen = [title(l.root)];
    for (let k = 1; k < GAMES.length; k++) {
      moveFocus(launcher, 'right');
      seen.push(title(l.root));
    }
    const from = GAMES.findIndex((g) => g.id === 'sweep');
    expect(seen).toEqual(GAMES.map((_, k) => GAMES[(from + k) % GAMES.length].name));
    moveFocus(launcher, 'left');
    expect(title(l.root)).toBe(seen[seen.length - 2]);
    expect(document.activeElement).toBe(l.root.querySelector('.bp__play'));
    moveFocus(launcher, 'down');
    expect(document.activeElement?.classList.contains('bp__mode--on')).toBe(true);
    tiles(l.root).find((t) => t.title === 'Đá bóng đội')!.dispatchEvent(new Event('pick'));
    expect(title(l.root)).toBe('Đá bóng đội');
    l.root.querySelector<HTMLElement>('.bp__play')!.click();
    await flush();
    expect(l.result()).toMatchObject({ game: 'soccer' });
  });

  it('puts the last game played first', () => {
    const store = new LauncherStore(memory());
    store.setLastGame('sweep');
    const l = open({ name: 'An', store });
    expect(title(l.root)).toBe('Thanh quét');
  });

  it('starts the game in focus: private room, public room, alone', async () => {
    const store = new LauncherStore(memory());
    store.setLastGame('sweep');
    const pick = (root: HTMLElement, label: string) => byText(root, label)!.click();
    const l = open({ name: 'An', store });
    pick(l.root, 'Phòng công khai');
    expect(l.result()).toBeNull(); // choosing a mode starts nothing
    l.root.querySelector<HTMLElement>('.bp__play')!.click();
    await flush();
    expect(l.result()).toEqual({ kind: 'create', game: 'sweep', isPublic: true });
    expect(l.root.querySelector('.launcher')).toBeNull();

    const m = open({ name: 'An', store });
    pick(m.root, 'Chơi với máy');
    m.root.querySelector<HTMLElement>('.bp__play')!.click();
    await flush();
    expect(m.result()).toEqual({ kind: 'solo', game: 'sweep' });
    expect(m.store.lastGame).toBe('sweep');

    const n = open({ name: 'An', store });
    n.root.querySelector<HTMLElement>('.bp__play')!.click();
    await flush();
    expect(n.result()).toMatchObject({ kind: 'create', isPublic: false });
  });

  it('wants a name before it does anything', async () => {
    const l = open();
    expect(l.root.querySelector('.profile')).not.toBeNull(); // opens the profile panel by itself
    l.root.querySelector<HTMLElement>('.sheet__close')!.click();
    l.root.querySelector<HTMLElement>('.bp__play')!.click();
    await flush();
    expect(l.result()).toBeNull();
    expect(l.toasts.join()).toContain('đặt tên');
    expect(l.root.querySelector('.profile')).not.toBeNull();
  });

  it('joins by code (normalised) from the code panel, and refuses a bad one', async () => {
    const l = open({ name: 'An' });
    byText(l.root, 'Nhập mã phòng')!.click();
    const input = l.root.querySelector('.joinbox input') as HTMLInputElement;
    input.value = '!!';
    byText(l.root, 'Vào phòng')!.click();
    expect(l.toasts.join()).toContain('Mã phòng gồm');
    input.value = 'k7-p2m';
    byText(l.root, 'Vào phòng')!.click();
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'K7P2M' });
  });

  it('offers a shared link first', async () => {
    const l = open({ name: 'An', invite: 'K7P2M' });
    expect(l.root.querySelector('.invite')!.textContent).toContain('K7P2M');
    byText(l.root, 'Vào ngay')!.click();
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'K7P2M' });
  });

  it('shows the open rooms of the game in focus, marks full ones, and joins one', async () => {
    const store = new LauncherStore(memory());
    store.setLastGame('stars');
    const l = open({ name: 'An', store, rooms: [room(), room({ code: 'FULL1', players: 8 }), room({ code: 'SWP11', game: 'sweep', host: 'Mi' })] });
    await flush();
    expect(l.root.querySelector('.bp__rooms')!.textContent).toContain('2 phòng đang mở');
    const rows = l.root.querySelectorAll<HTMLButtonElement>('.bp__room');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Lan');
    expect(rows[1].disabled).toBe(true);
    rows[0].click();
    await flush();
    expect(l.result()).toEqual({ kind: 'join', code: 'ABC12' });
  });

  it('says so when the server cannot be reached', async () => {
    const down = open({ name: 'An', rooms: null });
    await flush();
    expect(down.root.textContent).toContain('Không nối được máy chủ');
  });

  it('opens friends and settings from the top menu, and closes a panel', () => {
    const l = open({ name: 'An' });
    byText(l.root, 'Cài đặt')!.click();
    expect((l.root.querySelector('.sheet') as HTMLElement).style.display).toBe('');
    byText(l.root, 'Đóng')!.click();
    expect((l.root.querySelector('.sheet') as HTMLElement).style.display).toBe('none');
  });

  it('saves the profile and settings, and shows recent players', () => {
    const l = open({ name: 'An' });
    l.store.meet(['Bo', 'An'], 1_000_000 - 120_000);
    nav(l.root, 'Hồ sơ');
    const input = l.root.querySelector('.profile input') as HTMLInputElement;
    input.value = 'Anh';
    input.dispatchEvent(new Event('input'));
    (l.root.querySelectorAll('.swatch')[3] as HTMLElement).click(); // 0 is the "auto" one: this is colour 2
    expect(l.store.profile).toEqual({ name: 'Anh', color: 2 });
    nav(l.root, 'Cài đặt');
    expect(l.root.querySelector('.sheet')!.textContent).toContain('Độ nét');
    byText(l.root, 'Cao')!.click();
    expect(l.store.settings.quality).toBe('high');
    nav(l.root, 'Bạn bè');
    byText(l.root, 'Đóng')!.click();
    expect((l.root.querySelector('.sheet') as HTMLElement).style.display).toBe('none');
    nav(l.root, 'Bạn bè');
    expect(l.root.textContent).toContain('Bo');
    expect(l.root.textContent).toContain('2 phút trước');
    expect(l.root.textContent).not.toContain('An ·'); // the player themself is not a friend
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

describe('cup screens', () => {
  it('the lobby lets the host set a cup and shows points while one is on', () => {
    const calls: number[] = [];
    const g = { setCup: (n: number) => calls.push(n) } as never;
    const hub = new HubScreen(() => g, { show: () => {} } as never);
    hub.render(hubState({ cup: { done: 0, total: 0, canSet: true } }));
    const btn = [...hub.el.querySelectorAll('.cupbar button')].find((b) => b.textContent === '3 vòng') as HTMLButtonElement;
    btn.click();
    expect(calls).toEqual([3]);
    hub.render(hubState({ cup: { done: 1, total: 3, canSet: false }, players: [player({ mine: true, pts: 3 })] }));
    expect(hub.el.textContent).toContain('vòng 2/3');
    expect(hub.el.textContent).toContain('3 đ');
    expect([...hub.el.querySelectorAll('.cupbar button')].every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('the results screen lists the cup standings and crowns the winner at the end', () => {
    const s = new ResultsScreen(() => ({}) as never);
    const standings = [{ name: 'An', pts: 7, color: 0, me: true }, { name: 'Bo', pts: 4, color: 1, me: false }];
    s.render(resultsState({ cup: { done: 2, total: 3, final: false, standings } }));
    expect(s.el.textContent).toContain('vòng 2/3');
    expect(s.el.textContent).toContain('7 đ');
    s.render(resultsState({ cup: { done: 3, total: 3, final: true, standings } }));
    expect(s.el.textContent).toContain('Kết thúc giải đấu');
    expect(s.el.querySelector('.rs__cuprow')?.textContent).toContain('👑');
  });
});
