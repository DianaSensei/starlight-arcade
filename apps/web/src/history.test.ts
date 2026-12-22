import { describe, expect, it } from 'vitest';
import { bestGame, History, HISTORY_MAX, recordOf, RoundKeeper, type MatchRecord } from './history';
import type { Playable, ResultsState, Screen } from './playable';

const KEY = 'party.history.v1';
const memory = (init?: string) => {
  const m = new Map<string, string>(init === undefined ? [] : [[KEY, init]]);
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const person = (name: string, place: number, me = false) => ({ name, color: 0, team: -1, place, value: '', note: '', me });
const match = (o: Partial<MatchRecord> = {}): MatchRecord => ({
  at: 1000, game: 'stars', company: 'friends', place: 1, won: true, title: 'Bạn thắng!', score: 5, value: '5 sao', seconds: 60, kos: 0, falls: 0,
  players: [person('An', 1, true), person('Bo', 2)], awards: [], cup: '', ...o,
});
const results = (o: Partial<ResultsState> = {}): ResultsState => {
  const row = { value: '7 sao', color: 0, team: -1, note: '', gained: null };
  return {
    game: 'stars', title: 'Bạn thắng!', subtitle: '', won: true, awards: [], mine: { kos: 2, falls: 1 }, seconds: 59.7, canAgain: false, canContinue: true, cup: null,
    rows: [{ ...row, id: 'a', name: 'An', place: 1, mine: true, score: 7 }, { ...row, id: 'b', name: 'Bo', place: 2, mine: false, score: 3 }], ...o,
  };
};

describe('History', () => {
  it('keeps rounds newest first, and finds them again after a reload', () => {
    const mem = memory();
    const h = new History(mem);
    expect(h.works).toBe(true);
    h.add(match({ at: 1 }));
    h.add(match({ at: 2, company: 'bots', won: false, place: 2, game: 'sweep' }));
    const again = new History(mem);
    expect(again.list().map((r) => r.at)).toEqual([2, 1]);
    expect(again.list('bots').map((r) => r.at)).toEqual([2]);
    expect(again.totals('friends')).toMatchObject({ rounds: 1, wins: 1 });
    expect(again.list()[1]).toEqual(match({ at: 1 }));
  });

  it('drops the oldest rounds, but the totals still count them', () => {
    const h = new History(memory());
    for (let k = 0; k < HISTORY_MAX + 5; k++) h.add(match({ at: k }));
    expect(h.list().length).toBe(HISTORY_MAX);
    expect(h.list()[0].at).toBe(HISTORY_MAX + 4);
    expect(h.totals().rounds).toBe(HISTORY_MAX + 5);
  });

  it('counts streaks; a round alone neither adds to one nor ends it', () => {
    const h = new History(memory());
    const alone = match({ won: false, players: [person('An', 1, true)] });
    for (const r of [match(), match(), alone, match(), match({ won: false }), match()]) h.add(r);
    expect(h.totals()).toMatchObject({ rounds: 6, wins: 4, streak: 1, bestStreak: 3 });
  });

  it('says when a score is the best yet, but not for the first round', () => {
    const h = new History(memory());
    expect(h.add(match({ score: 5 })).best).toBe(false);
    expect(h.add(match({ score: 5 })).best).toBe(false);
    expect(h.add(match({ score: 6 })).best).toBe(true);
    expect(h.add(match({ game: 'collapse', score: null })).best).toBe(false);
    expect(h.totals().games.stars?.best).toBe(6);
  });

  it('reads what it can of damaged data and leaves out the rest', () => {
    for (const raw of ['not json', '[]', 'null', '{"rounds":5,"totals":[]}']) {
      const h = new History(memory(raw));
      expect(h.list()).toEqual([]);
      expect(h.totals().rounds).toBe(0);
    }
    const raw = JSON.stringify({ rounds: [match(), { at: 1 }, { ...match(), game: 'chess' }, { ...match(), players: [{}] }, 7], totals: { all: { rounds: 4, wins: 'x', games: { stars: { rounds: 4 }, chess: {} } } } });
    const h = new History(memory(raw));
    expect(h.list().length).toBe(1);
    expect(h.totals()).toEqual({ rounds: 4, wins: 0, streak: 0, bestStreak: 0, games: { stars: { rounds: 4, wins: 0, best: 0 } } });
  });

  it('goes on without storage, and says that nothing is kept', () => {
    const blocked = { getItem: () => null, setItem: () => { throw new Error('blocked'); } };
    for (const s of [null, blocked]) {
      const h = new History(s);
      expect(h.works).toBe(false);
      h.add(match());
      expect(h.list().length).toBe(1);
    }
  });

  it('names the strongest game once there are a few rounds to go by', () => {
    const h = new History(memory());
    h.add(match({ game: 'bomb' }));
    h.add(match({ game: 'bomb' }));
    expect(bestGame(h.totals())).toBeNull();
    for (const won of [true, false, true]) h.add(match({ game: 'paint', won }));
    expect(bestGame(h.totals())).toBe('paint');
  });
});

describe('recordOf', () => {
  it('writes down the round as its results show it', () => {
    const r = recordOf(results({ cup: { done: 2, total: 3, final: false, next: 'bomb', standings: [] } }), 'friends', 5)!;
    expect(r).toMatchObject({ at: 5, game: 'stars', place: 1, won: true, score: 7, seconds: 60, kos: 2, falls: 1, cup: 'Vòng 2/3' });
    expect(r.players.map((p) => [p.name, p.me])).toEqual([['An', true], ['Bo', false]]);
    expect(recordOf(results({ game: 'collapse', mine: null }), 'bots', 5)).toMatchObject({ score: null, kos: null });
  });
  it('keeps nothing for somebody who only watched', () => {
    expect(recordOf(results({ rows: results().rows.map((r) => ({ ...r, mine: false })) }), 'friends', 5)).toBeNull();
  });
});

describe('RoundKeeper', () => {
  const setup = () => {
    const h = new History(memory());
    const g = { screen: 'hub' as Screen, results: () => results() };
    const keeper = new RoundKeeper(h, 'friends', () => 9);
    return { h, keeper, g, look: (screen: Screen) => ((g.screen = screen), keeper.watch(g as unknown as Playable)) };
  };
  it('keeps each round once, however long its results stay', () => {
    const { h, look } = setup();
    expect(['hub', 'countdown', 'playing', 'results', 'results', 'hub'].map((s) => look(s as Screen))).toEqual([false, false, false, true, false, false]);
    expect(h.list().length).toBe(1);
    look('playing');
    look('results');
    expect(h.list().length).toBe(2);
  });
  it('keeps nothing for results it never saw a round for (joining a room at that moment)', () => {
    const { h, look } = setup();
    look('results');
    expect(h.list().length).toBe(0);
  });
  it('has a word about a record, until the next round', () => {
    const { h, keeper, look } = setup();
    h.add(match({ score: 6 }));
    look('playing');
    look('results');
    expect(keeper.note).toBe('Kỷ lục mới của bạn: 7 sao');
    look('countdown');
    expect(keeper.note).toBe('');
  });
});
