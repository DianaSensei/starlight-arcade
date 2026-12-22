import { describe, expect, it } from 'vitest';
import { LocalGame } from './game';
import { GAMES, gameInfo, GoalMemory, resultRows, resultTitle, type PlayerView, type RoundView } from './games';
import { RoundLog } from './roundLog';

const idle = () => ({ mx: 0, mz: 0, shove: false });

describe('game registry', () => {
  it('has a complete entry per game with unique ids', () => {
    expect(new Set(GAMES.map((g) => g.id)).size).toBe(GAMES.length);
    for (const g of GAMES) {
      expect(g.name).not.toBe('');
      expect(g.icon).not.toBe('');
      expect(gameInfo(g.id)).toBe(g);
    }
  });
});

describe('LocalGame with a hub', () => {
  it('starts in the hub, picks a game, plays, and comes back to the hub', () => {
    const game = new LocalGame(() => 5, 3, 'collapse', true);
    expect(game.screen).toBe('hub');
    expect(game.hub().canPick).toBe(true);
    game.pick('stars');
    expect(game.hub().selected).toBe('stars');
    game.ready();
    expect(['countdown', 'playing']).toContain(game.screen);
    let guard = 0;
    while (game.screen !== 'results' && guard++ < 60 * 200) game.update(1 / 60, idle);
    expect(game.screen).toBe('results');
    expect(game.results().canAgain).toBe(true);
    game.toHub();
    expect(game.screen).toBe('hub');
  });

  it('calls onLeave', () => {
    let left = 0;
    const game = new LocalGame(() => 1, 0, 'collapse', true, () => left++);
    game.leave();
    expect(left).toBe(1);
  });
});

describe('football texts', () => {
  const player = (id: string, team: number, o: Partial<PlayerView> = {}): PlayerView => ({ id, name: id, alive: true, score: 0, mine: false, color: 0, carry: false, team, ...o });
  const view = (o: Partial<RoundView> = {}): RoundView => ({
    phase: 'playing', players: [player('An', 0, { mine: true, score: 2 }), player('Binh', 1), player('Chi', 0)], roundSec: 10, timeLeftSec: 80, bombSec: null, goals: [2, 1], goal: null,
    placements: [{ id: 'An', place: 1 }, { id: 'Chi', place: 1 }, { id: 'Binh', place: 3 }], spectator: false, myKos: 0, ...o,
  });
  const def = gameInfo('soccer');

  it('the top line has the score and the clock, then the golden goal', () => {
    expect(def.top(view())).toMatchObject({ text: '1:20', goals: [2, 1], note: '', hot: false });
    expect(def.top(view({ goals: [1, 1], timeLeftSec: 0 })).note).toContain('Bàn thắng vàng');
  });

  it('tells each player their side and which goal is theirs to shoot at', () => {
    expect(def.intro?.(view())).toMatch(/Đỏ.*bên phải/);
    expect(def.intro?.(view({ players: [player('An', 1, { mine: true })] }))).toMatch(/Xanh.*bên trái/);
  });

  it('the result is the team\'s: won, lost or a draw, with the score', () => {
    expect(resultTitle(view())).toEqual({ title: 'Đội bạn thắng!', subtitle: 'Đỏ 2 – 1 Xanh', won: true });
    expect(resultTitle(view({ goals: [0, 3] }))).toMatchObject({ title: 'Đội bạn thua', won: false });
    expect(resultTitle(view({ goals: [1, 1] }))).toMatchObject({ title: 'Hoà', won: false });
    expect(resultRows(def, view()).map((r) => [r.value, r.team])).toEqual([['2 bàn', 0], ['0 bàn', 0], ['0 bàn', 1]]);
  });

  it('a goal is announced for a moment, by name or as an own goal', () => {
    const m = new GoalMemory();
    m.note([{ t: 'goal', team: 0, id: 'a' }], 20);
    expect(m.view(20.5, () => 'An')).toEqual({ team: 0, name: 'An' });
    expect(def.banner(view({ goal: { team: 0, name: 'An' } }))).toBe('VÀO! An ghi bàn cho đội Đỏ');
    expect(def.banner(view({ goal: { team: 1, name: '' } }))).toContain('Phản lưới');
    expect(m.view(23, () => 'An')).toBeNull();
    expect(m.view(1, () => 'An')).toBeNull(); // the next round starts its clock again
  });
});

describe('how a player is doing', () => {
  const p = (id: string, o: Partial<PlayerView> = {}): PlayerView => ({ id, name: id, alive: true, score: 0, mine: false, color: 0, carry: false, team: -1, ...o });
  const view = (players: PlayerView[], o: Partial<RoundView> = {}): RoundView => ({
    phase: 'playing', players, roundSec: 10, timeLeftSec: 8, bombSec: null, goals: null, goal: null, placements: [], spectator: false, myKos: 0, ...o,
  });
  const stars = gameInfo('stars');
  const bomb = gameInfo('bomb');

  it('in the point games: the place, and how far to the first (or ahead of the second)', () => {
    const at = (mine: number) => stars.standing(view([p('An', { mine: true, score: mine }), p('Bo', { score: 5 }), p('Cy', { score: 3 })]));
    expect(at(3)).toEqual({ title: 'Hạng 2', sub: 'Kém Bo: 2 sao' });
    expect(at(6)).toEqual({ title: 'Hạng 1', sub: 'Hơn Bo: 1 sao' });
    expect(at(5)).toEqual({ title: 'Hạng 1', sub: 'Bằng Bo' });
    expect(stars.standing(view([p('Bo')]))).toBeNull(); // watching
  });

  it('equal points share a place, and the last ten seconds are hot', () => {
    const v = view([p('An', { score: 2 }), p('Bo', { score: 4 }), p('Cy', { score: 2 })]);
    expect(stars.board(v).map((r) => [r.name, r.place])).toEqual([['Bo', 1], ['An', 2], ['Cy', 2]]);
    expect(stars.top(v).hot).toBe(true);
    expect(stars.top({ ...v, timeLeftSec: 40 }).hot).toBe(false);
  });

  it('the bomb is marked on whoever holds it, and its fuse is the clock', () => {
    const v = view([p('An', { mine: true, carry: true }), p('Bo'), p('Cy', { alive: false })], { bombSec: 2.2 });
    expect(bomb.board(v).map((r) => [r.name, r.icon, r.out])).toEqual([['An', 'bomb', false], ['Bo', null, false], ['Cy', 'fall', true]]);
    expect(bomb.top(v)).toMatchObject({ text: '3', hot: true, note: 'Còn 2/3 người' });
    expect(bomb.standing(v)?.title).toBe('Đang ôm bom');
    expect(bomb.standing({ ...v, players: [p('An', { mine: true })], myKos: 2 })).toEqual({ title: 'Đang trụ', sub: 'Đẩy rơi 2 người' });
  });

  it('the results say how long somebody lasted, when the round was seen whole', () => {
    const def = gameInfo('collapse');
    const log = new RoundLog();
    log.reset();
    log.note([], 0, []);
    log.note([{ t: 'out', id: 'Bo' }], 34.4, []);
    const v = view([p('An', { mine: true }), p('Bo', { alive: false })], { placements: [{ id: 'An', place: 1 }, { id: 'Bo', place: 2 }] });
    expect(resultRows(def, v, log).map((r) => r.value)).toEqual(['Trụ đến cuối', 'Trụ 34 giây']);
    log.miss();
    expect(resultRows(def, v, log).map((r) => r.value)).toEqual(['Trụ đến cuối', 'Bị loại']);
    expect(resultTitle(v, def)).toEqual({ title: 'Bạn thắng!', subtitle: '', won: true });
  });
});
