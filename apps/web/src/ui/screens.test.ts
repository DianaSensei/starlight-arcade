import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardRow, ResultRow } from '../games';
import { EMPTY_SEAT, type Spot } from '../partyScene';
import type { FeedLine, HubState, HudState, Playable, PlayerRow, ResultsState, Screen, Who } from '../playable';
import { HubScreen, waitingFor } from './hubScreen';
import { HudScreen } from './hudScreen';
import { PauseMenu } from './pauseMenu';
import { ResultsScreen } from './resultsScreen';
import { UiRoot } from './root';
import { record } from './seatPlates';
import { Toasts } from './toasts';

const player = (o: Partial<PlayerRow> = {}): PlayerRow => ({
  id: 'a', name: 'An', ready: false, host: false, spectator: false, away: false, mine: false, bot: false, colorIndex: 0, pts: 0, wins: 0, rounds: 0, streak: 0, pingMs: null, ...o,
});

const hubState = (o: Partial<HubState> = {}): HubState => ({
  mode: 'online', roomCode: 'K7P2M', inviteLink: 'http://x/?room=K7P2M', status: 'online', pingMs: 40,
  players: [player({ mine: true, host: true }), player({ id: 'b', name: 'Bo', ready: true, colorIndex: 1 })],
  maxPlayers: 8, selected: 'collapse', canPick: true, meReady: false, canReady: true, readyCount: 1, needCount: 2, readyLabel: 'Sẵn sàng', cup: { done: 0, total: 0, canSet: true }, ...o,
});

const line = (o: Partial<BoardRow> = {}): BoardRow => ({ place: 1, name: 'An', value: '3', icon: 'star', mine: false, out: false, color: 0, team: -1, ...o });
const who = (name: string, mine = false): Who => ({ name, color: 0, team: -1, mine });
const news = (key: number, o: Partial<FeedLine> = {}): FeedLine => ({ key, kind: 'ko', a: who('An', true), b: who('Bo'), note: '', ...o });

const hudState = (o: Partial<HudState> = {}): HudState => ({
  game: 'stars', phase: 'playing', countdown: 0, top: { icon: 'clock', text: '0:30', note: '', hot: false, goals: null },
  board: [line({ mine: true }), line({ place: 2, name: 'Bo', value: '1', out: true })],
  standing: { title: 'Hạng 1', sub: 'Hơn Bo: 2 sao' }, feed: [], round: '', banner: '', shoveReady: 0.5, dashReady: 1, event: { kind: 0, frac: 0, dir: 0 },
  mapName: 'Đảo tròn · Sàn băng', power: 0, powerFrac: 0, hint: 'nhặt sao', status: 'online', pingMs: null, spectating: false, ...o,
});

const ranked = (o: Partial<ResultRow> = {}): ResultRow => ({ id: 'a', place: 1, name: 'An', value: '45 s', mine: false, color: 0, team: -1, note: '', score: 0, gained: null, ...o });

const resultsState = (o: Partial<ResultsState> = {}): ResultsState => ({
  game: 'collapse', title: 'Bạn thắng!', subtitle: '', won: true, awards: [], mine: null, seconds: 45, canAgain: false, canContinue: true, cup: null,
  rows: [ranked({ mine: true }), ranked({ id: 'b', place: 2, name: 'Bo', value: 'Trụ 30 giây', color: 1 })], ...o,
});

function fake(over: Partial<Playable> & { screen?: Screen } = {}) {
  const calls: string[] = [];
  const g = {
    generation: 0, game: 'collapse', stars: [], roundTick: 0, screen: 'hub', tiles: [], bodies: [],
    update: () => {}, takeEvents: () => [], takeNotices: () => [],
    hub: () => hubState(), hud: () => hudState(), results: () => resultsState(),
    pick: (id: string) => void calls.push(`pick:${id}`), setCup: (n: number) => void calls.push(`cup:${n}`),
    ready: () => void calls.push('ready'), again: () => void calls.push('again'),
    toHub: () => void calls.push('toHub'), leave: () => void calls.push('leave'),
    ...over,
  } as unknown as Playable;
  return { g, calls };
}

const buttons = (el: HTMLElement) => [...el.querySelectorAll('button')];
/** A button by its label, or by its tooltip (the icon buttons have no text). */
const byText = (el: HTMLElement, t: string) => buttons(el).find((b) => b.textContent?.includes(t)) ?? buttons(el).find((b) => b.title.includes(t));
const text = (el: HTMLElement, sel: string) => el.querySelector(sel)?.textContent ?? '';
const spot = (id: string, x = 0): Spot => ({ id, x, z: 0, top: 2, feet: 0 });
const flat = (x: number, y: number, z: number, out: { x: number; y: number }) => {
  out.x = x * 10;
  out.y = y * 10 + z;
  return out;
};

beforeEach(() => document.body.replaceChildren());

describe('HubScreen', () => {
  it('has the room code and the invitation, and says who is only watching', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState({ players: [player({ mine: true }), player({ id: 'c', name: 'Cy', spectator: true })] }));
    expect(text(s.el, '.lobby__code')).toBe('K7P2M');
    expect(text(s.el, '.lobby__watch')).toContain('Cy đang xem');
  });

  it('writes the name, the state, the record and the ping around everybody on the stage', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    const state = hubState({
      players: [
        player({ mine: true, host: true, wins: 3, rounds: 5, streak: 2, pingMs: 24.4 }), player({ id: 'b', name: 'Bo', ready: true, rounds: 2, pingMs: 230 }),
        player({ id: 'c', name: 'Cy', away: true, pingMs: 20 }), player({ id: 'd', name: 'Di', spectator: true }),
      ],
    });
    s.place(state, [spot('a'), spot('b', 5), spot('c', 9), spot(EMPTY_SEAT, 14)], flat);
    const heads = [...s.el.querySelectorAll<HTMLElement>('.seat__head')];
    const feet = [...s.el.querySelectorAll<HTMLElement>('.seat__foot')];
    expect(heads.map((e) => text(e, '.seat__name'))).toEqual(['An', 'Bo', 'Cy']); // Di watches: no place on the stage
    expect(heads[0].querySelector('[data-icon="crown"]')).not.toBeNull();
    expect(heads[0].classList.contains('plate--me')).toBe(true);
    expect(heads[1].querySelector('[data-icon="check"]')).not.toBeNull();
    expect(heads[1].style.transform).toContain('translate3d(50.0px, 20.0px');
    expect(feet[0].textContent).toBe('3 thắng · chuỗi 224 ms');
    expect(feet[1].querySelector('.seat__ping--slow')!.textContent).toBe('230 ms');
    expect(feet[2].textContent).toContain('Đang vắng');
    expect(s.el.querySelector<HTMLElement>('.seat__invite')!.style.display).toBe('');
    // Somebody leaves and the room is full: their words go too, and nobody can be invited.
    s.place(hubState({ players: [player({ mine: true })] }), [spot('a')], flat);
    expect(s.el.querySelectorAll('.seat__head').length).toBe(1);
    expect(s.el.querySelector<HTMLElement>('.seat__invite')!.style.display).toBe('none');
  });

  it('a changing ping or record does not rebuild the panels: the buttons and the focus stay', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    document.body.append(s.el);
    s.render(hubState({ pingMs: 40 }));
    const pick = byText(s.el, 'Tranh sao')!;
    pick.focus();
    s.render(hubState({ pingMs: 55, players: [player({ mine: true, host: true, pingMs: 55, wins: 1 }), player({ id: 'b', name: 'Bo', ready: true, colorIndex: 1, pingMs: 70 })] }));
    expect(byText(s.el, 'Tranh sao')).toBe(pick);
    expect(document.activeElement).toBe(pick);
    // A real change (someone readies up) rebuilds, and the focus returns to the same place.
    s.render(hubState({ readyCount: 2 }));
    expect(byText(s.el, 'Tranh sao')).not.toBe(pick);
    expect(document.activeElement).toBe(byText(s.el, 'Tranh sao'));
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
    expect(s2.el.textContent).toContain('Chủ phòng chọn game');
  });

  it('presses ready, and disables the button when it cannot', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState());
    s.el.querySelector<HTMLElement>('.lobby__ready')!.click();
    expect(calls).toEqual(['ready']);
    s.render(hubState({ canReady: false }));
    expect(s.el.querySelector<HTMLButtonElement>('.lobby__ready')!.disabled).toBe(true);
  });

  it('says who the room is waiting for', () => {
    const cy = player({ id: 'c', name: 'Cy' });
    const bo = player({ id: 'b', name: 'Bo' });
    const me = player({ mine: true, ready: true });
    const say = (o: Partial<HubState>) => waitingFor(hubState({ meReady: true, readyCount: 1, needCount: 3, ...o }));
    expect(say({ players: [me, bo, cy] })).toBe('1/3 đã sẵn sàng, còn chờ Bo và 1 người');
    expect(say({ players: [me, { ...bo, ready: true }, cy], readyCount: 2 })).toBe('2/3 đã sẵn sàng, còn chờ Cy');
    expect(say({ players: [{ ...me, ready: false }, { ...bo, ready: true }], meReady: false, needCount: 2 })).toBe('1/2 đã sẵn sàng, mọi người chờ bạn');
    // Nobody waits for somebody who is away or only watching.
    expect(say({ players: [me, { ...bo, away: true }, { ...cy, spectator: true }], needCount: 2 })).toBe('Sắp vào ván');
    expect(say({ players: [{ ...me, ready: false }], meReady: false, readyCount: 0, needCount: 1 })).toContain('Gửi mã');
    expect(say({ mode: 'local', needCount: 4 })).toBe('Bạn và 3 máy');
    expect(say({ status: 'reconnecting' })).toContain('đang nối lại');
  });

  it('leaves, and keeps the page when nothing changed', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState());
    byText(s.el, 'Rời phòng')!.click();
    expect(calls).toEqual(['leave']);
    const ready = s.el.querySelector('.lobby__ready');
    s.render(hubState());
    expect(s.el.querySelector('.lobby__ready')).toBe(ready);
  });

  it('copies the invite link, or shows it when the browser refuses', async () => {
    const write = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    const toasts = new Toasts();
    const { g } = fake();
    const s = new HubScreen(() => g, toasts);
    s.render(hubState());
    byText(s.el, 'Chép link')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(write).toHaveBeenCalledWith('http://x/?room=K7P2M');
    expect(toasts.el.textContent).toContain('Đã chép');
    byText(s.el, 'Mời thêm bạn')!.click(); // the empty place on the stage does the same
    await new Promise((r) => setTimeout(r, 0));
    expect(toasts.el.textContent).toContain('Chép tay: http://x/?room=K7P2M');
  });

  it('local mode has no room code and no cup', () => {
    const { g } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState({ mode: 'local', roomCode: null, inviteLink: null }));
    expect(s.el.textContent).not.toContain('Chép mã');
    expect(s.el.querySelector('.lobby__cup')).toBeNull();
    expect(byText(s.el, 'Màn hình chính')).toBeDefined();
  });

  it('the host sets a cup; once it runs it only shows, and so do the points', () => {
    const { g, calls } = fake();
    const s = new HubScreen(() => g, new Toasts());
    s.render(hubState());
    byText(s.el, 'Tắt')!.click(); // already so
    byText(s.el, '3 vòng')!.click();
    expect(calls).toEqual(['cup:3']);
    s.render(hubState({ cup: { done: 1, total: 3, canSet: false }, canPick: false }));
    expect(text(s.el, '.lobby__cup')).toBe('Giải đấu, vòng 2/3');
    expect(s.el.querySelector('.lobby__cup button')).toBeNull();
    expect(text(s.el, '.lobby__picker')).toContain('các game đi lần lượt');
    expect(record(player({ pts: 7, wins: 2 }), true)).toBe('7 điểm · 2 thắng');
  });

  it('a record says what there is to say', () => {
    expect(record(player(), false)).toBe('Mới vào');
    expect(record(player({ bot: true }), false)).toBe('Máy');
    expect(record(player({ rounds: 4 }), false)).toBe('4 ván');
    expect(record(player({ rounds: 4, wins: 1, streak: 1 }), false)).toBe('1 thắng');
  });
});

describe('HudScreen', () => {
  it('shows the clock, the ranking, how this player is doing and how recharged the push is', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ round: 'Vòng 2/3' }), 60);
    expect(text(s.el, '.hud__game')).toBe('Tranh saoVòng 2/3 · Đảo tròn · Sàn băng');
    expect(text(s.el, '.hud__time')).toBe('0:30');
    expect(s.el.querySelectorAll('.score').length).toBe(2);
    expect(text(s.el, '.score--me')).toContain('An');
    expect(text(s.el, '.score--out')).toContain('Bo');
    expect(text(s.el, '.hud__me')).toBe('Hạng 1Hơn Bo: 2 sao');
    const push = s.el.querySelector<HTMLElement>('.key--push')!;
    expect(push.style.getPropertyValue('--ready')).toBe('0.50');
    expect(push.classList.contains('key--ready')).toBe(false);
    s.render(hudState({ shoveReady: 1 }), 60);
    expect(push.classList.contains('key--ready')).toBe(true);
  });

  it('the goals stand on either side of the clock, which turns hot at the end', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ game: 'soccer', top: { icon: 'clock', text: '0:09', note: '', hot: true, goals: [2, 1] } }), 60);
    expect(text(s.el, '.hud__clock')).toBe('20:091');
    expect(s.el.querySelector('.hud__clock--hot')).not.toBeNull();
  });

  it('names the event going on, with the wind direction, and hides it when none', () => {
    const s = new HudScreen(() => {});
    const ev = s.el.querySelector<HTMLElement>('.hud__event')!;
    s.render(hudState({ event: { kind: 1, frac: 0.5, dir: 2 } }), 60);
    expect(ev.style.display).toBe('');
    expect(ev.textContent).toContain('Gió thổi');
    expect(ev.querySelector<HTMLElement>('.hud__wind')!.style.transform).toBe('rotate(0deg)'); // to the right, as the arrow is drawn
    expect(ev.querySelector<HTMLElement>('.meter__fill')!.style.width).toBe('50%');
    s.render(hudState(), 60);
    expect(ev.style.display).toBe('none');
  });

  it('shows the power held and how long it lasts', () => {
    const s = new HudScreen(() => {});
    const pw = s.el.querySelector<HTMLElement>('.hud__power')!;
    s.render(hudState({ power: 2, powerFrac: 0.25 }), 60);
    expect(pw.textContent).toContain('Khiên');
    expect(pw.querySelector<HTMLElement>('.meter__fill')!.style.width).toBe('25%');
    s.render(hudState(), 60);
    expect(pw.style.display).toBe('none');
  });

  it('adds and drops lines of news without touching the others', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ feed: [news(1), news(2, { a: null, b: who('Cy'), kind: 'fall', note: 'tự rơi' })] }), 60);
    const rows = [...s.el.querySelectorAll('.feed')];
    expect(rows.map((r) => r.textContent)).toEqual(['AnBo', 'Cytự rơi']);
    expect(rows[0].classList.contains('feed--mine')).toBe(true);
    s.render(hudState({ feed: [news(2), news(3)] }), 60);
    expect([...s.el.querySelectorAll('.feed')][0]).toBe(rows[1]);
    expect(s.el.querySelectorAll('.feed').length).toBe(2);
  });

  it('counts down with a big number and hides the ranking', () => {
    const s = new HudScreen(() => {});
    s.render(hudState({ phase: 'countdown', countdown: 2.4 }), 60);
    expect(text(s.el, '.hud__count')).toBe('3');
    s.render(hudState({ phase: 'countdown', countdown: 0.2 }), 60);
    expect(text(s.el, '.hud__count')).toBe('1');
    expect(s.el.querySelector<HTMLElement>('.hud__board')!.style.display).toBe('none');
    s.render(hudState(), 60);
    expect(text(s.el, '.hud__count')).toBe('');
  });

  it('shows a banner and a connection warning, opens the menu, and hides the keys once out', () => {
    const open = vi.fn();
    const s = new HudScreen(open);
    s.showStats = false;
    s.render(hudState({ banner: 'Bạn đã rơi', status: 'reconnecting', pingMs: 80, board: [line({ mine: true, out: true })] }), 30);
    expect(text(s.el, '.hud__banner')).toBe('Bạn đã rơi');
    const net = s.el.querySelector<HTMLElement>('.hud__net')!;
    expect(net.textContent).toContain('Mất kết nối');
    expect(net.textContent).toContain('80');
    expect(net.style.display).toBe(''); // a lost connection shows even with the numbers switched off
    expect(s.el.querySelector<HTMLElement>('.hud__keys')!.style.display).toBe('none');
    s.el.querySelector<HTMLElement>('.hud__menu')!.click();
    expect(open).toHaveBeenCalled();
    s.render(hudState(), 30);
    expect(net.style.display).toBe('none');
  });
});

describe('ResultsScreen', () => {
  it('shows the title and the ranking, with one button to move on online', () => {
    const { g, calls } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState({ subtitle: 'Đẩy rơi 2 người' }));
    expect(text(s.el, '.results__title')).toBe('Bạn thắng!');
    expect(text(s.el, '.rs__sub')).toBe('Đẩy rơi 2 người');
    const rows = [...s.el.querySelectorAll('.rs__row')];
    expect(rows.map((r) => r.textContent)).toEqual(['1An45 s', '2BoTrụ 30 giây']);
    expect(rows[0].classList.contains('rank--me')).toBe(true);
    expect(buttons(s.el).length).toBe(1);
    byText(s.el, 'Về phòng chờ')!.click();
    expect(calls).toEqual(['toHub']);
  });

  it('lists all eight players', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState({ rows: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ranked({ id: `p${n}`, place: n, name: `P${n}`, mine: n === 7 })) }));
    expect(s.el.querySelectorAll('.rs__row').length).toBe(8);
    expect(text(s.el, '.rank--me')).toContain('P7');
  });

  it('shows the titles won and a new record', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    s.extra = 'Kỷ lục mới của bạn: 12 sao';
    s.render(resultsState({ awards: [{ id: 'ko', title: 'Vua đẩy', note: 'Đẩy rơi 3 người', who: who('Bo') }] }));
    expect(text(s.el, '.award')).toBe('Vua đẩyBoĐẩy rơi 3 người');
    expect(text(s.el, '.rs__best')).toContain('12 sao');
  });

  it('is left alone while nothing changes, and rebuilt when something does', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState());
    const list = s.el.querySelector('.rs__list');
    s.render(resultsState());
    expect(s.el.querySelector('.rs__list')).toBe(list);
    s.render(resultsState({ title: 'Khác' }));
    expect(s.el.querySelector('.rs__list')).not.toBe(list);
  });

  it('names the people on the podium, and only them', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState());
    s.place([spot('a', 3)], flat);
    const plates = [...s.el.querySelectorAll<HTMLElement>('.plate')];
    expect(plates.map((p) => p.style.visibility)).toEqual(['', 'hidden']);
    expect(plates[0].style.transform).toContain('translate3d(30.0px, 20.0px');
  });

  it('local results offer play again and another game', () => {
    const { g, calls } = fake();
    const s = new ResultsScreen(() => g);
    s.render(resultsState({ canAgain: true, canContinue: false }));
    byText(s.el, 'Chơi lại')!.click();
    byText(s.el, 'Đổi game')!.click();
    expect(calls).toEqual(['again', 'toHub']);
  });

  it('in a cup: the points gained, the standings, the next game, and the champion at the end', () => {
    const { g } = fake();
    const s = new ResultsScreen(() => g);
    const standings = [{ name: 'An', pts: 7, color: 0, me: true }, { name: 'Bo', pts: 4, color: 1, me: false }];
    s.render(resultsState({ rows: [ranked({ gained: 5 })], cup: { done: 2, total: 3, final: false, next: 'stars', standings } }));
    expect(text(s.el, '.rs__gained')).toBe('+5');
    expect(text(s.el, '.rs__cup')).toBe('Giải đấu, vòng 2/3An7Bo4Tiếp theo: Tranh sao');
    expect(byText(s.el, 'Vòng tiếp theo')).toBeDefined();
    s.render(resultsState({ cup: { done: 3, total: 3, final: true, next: null, standings } }));
    expect(text(s.el, '.rs__cup')).toContain('An vô địch giải đấu!');
    s.render(resultsState({ cup: { done: 3, total: 3, final: true, next: null, standings: standings.map((p) => ({ ...p, pts: 6 })) } }));
    expect(text(s.el, '.rs__cup')).toContain('An và Bo vô địch');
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
    byText(p.el, 'Chơi tiếp')!.click();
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
    const ui = new UiRoot(root, 0);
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

  it('the arena stays for a moment after the round, with the headline over it, and then the results come', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const root = document.createElement('div');
    let screen: Screen = 'playing';
    const { g } = fake();
    Object.defineProperty(g, 'screen', { get: () => screen });
    const ui = new UiRoot(root, 1500);
    ui.attach(g);
    ui.update(60);
    screen = 'results';
    ui.update(60);
    expect(ui.screen).toBe('playing');
    expect(text(root, '.hud__banner')).toBe('Bạn thắng!');
    vi.advanceTimersByTime(1400);
    ui.update(60);
    expect(ui.screen).toBe('playing');
    vi.advanceTimersByTime(200);
    ui.update(60);
    expect(ui.screen).toBe('results');
    vi.useRealTimers();
  });
});
