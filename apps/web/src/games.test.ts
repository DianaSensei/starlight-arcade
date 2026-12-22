import { describe, expect, it } from 'vitest';
import { LocalGame } from './game';
import { GAMES, gameInfo, GoalMemory, resultRows, resultTitle, type PlayerView, type RoundView } from './games';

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
    placements: [{ id: 'An', place: 1 }, { id: 'Chi', place: 1 }, { id: 'Binh', place: 3 }], spectator: false, ...o,
  });
  const def = gameInfo('soccer');

  it('the top line has the score and the clock, then the golden goal', () => {
    expect(def.top(view())).toBe('🔴 2 – 1 🔵  ·  Còn 80 s');
    expect(def.top(view({ goals: [1, 1], timeLeftSec: 0 }))).toContain('Bàn thắng vàng');
  });

  it('tells each player their side and which goal is theirs to shoot at', () => {
    expect(def.intro?.(view())).toMatch(/Đỏ.*bên phải/);
    expect(def.intro?.(view({ players: [player('An', 1, { mine: true })] }))).toMatch(/Xanh.*bên trái/);
  });

  it('the result is the team\'s: won, lost or a draw, with the score', () => {
    expect(resultTitle(view())).toEqual({ title: 'Đội bạn thắng!', subtitle: '🔴 2 – 1 🔵' });
    expect(resultTitle(view({ goals: [0, 3] })).title).toBe('Đội bạn thua');
    expect(resultTitle(view({ goals: [1, 1] })).title).toBe('Hoà');
    expect(resultRows(def, view()).map((r) => r.value)).toEqual(['🔴 2 bàn', '🔴 0 bàn', '🔵 0 bàn']);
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
