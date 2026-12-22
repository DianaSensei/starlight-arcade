import { describe, expect, it } from 'vitest';
import type { RoundEvent } from '@starlight/party-sim';
import { LocalGame } from './game';
import { awardsOf, FEED_MAX, remark, RoundLog } from './roundLog';

const bodies = (o: Record<string, number>) => Object.entries(o).map(([id, score]) => ({ id, score }));
const none = bodies({ a: 0, b: 0, c: 0 });

describe('RoundLog', () => {
  it('a shove shows a line, and the same two shoving again do not add another', () => {
    const l = new RoundLog();
    l.note([{ t: 'shove', id: 'a', hit: ['b'] }], 1, none);
    l.note([{ t: 'shove', id: 'a', hit: ['b'] }], 2, none);
    expect(l.feed(2).map((i) => [i.kind, i.a, i.b])).toEqual([['shove', 'a', 'b']]);
    expect(l.feed(5)).toEqual([]);
    expect(l.tally('a').hits).toBe(2);
    expect(l.tally('b').taken).toBe(2);
    l.note([{ t: 'shove', id: 'a', hit: [] }], 6, none); // into the air
    expect(l.tally('a').hits).toBe(2);
  });

  it('a fall soon after a shove belongs to whoever shoved last, a later one to nobody', () => {
    const l = new RoundLog();
    l.note([{ t: 'shove', id: 'a', hit: ['b'] }], 1, none);
    l.note([{ t: 'shove', id: 'c', hit: ['b'] }], 2, none);
    l.note([{ t: 'out', id: 'b' }], 3.5, none);
    expect(l.tally('c').kos).toBe(1);
    expect(l.tally('a').kos).toBe(0);
    expect(l.feed(3.5).map((i) => [i.kind, i.a, i.b])).toEqual([['ko', 'c', 'b']]);
    l.note([{ t: 'shove', id: 'a', hit: ['c'] }], 10, none);
    l.note([{ t: 'respawn', id: 'c' }], 13.5, none);
    expect(l.tally('a').kos).toBe(0);
    expect(l.tally('c').falls).toBe(1);
  });

  it('says what a fall cost', () => {
    const l = new RoundLog();
    l.note([], 1, bodies({ a: 0, b: 7 }));
    l.note([{ t: 'respawn', id: 'b' }], 2, bodies({ a: 0, b: 3 }));
    expect(l.feed(2)[0]).toMatchObject({ kind: 'fall', b: 'b', lost: 4 });
  });

  it('somebody blown up did not fall', () => {
    const l = new RoundLog();
    l.note([{ t: 'bombPass', from: 'a', id: 'b' }], 1, none);
    l.note([{ t: 'boom', id: 'b', x: 0, z: 0 }, { t: 'out', id: 'b' }], 2, none);
    expect(l.tally('b').falls).toBe(0);
    expect(l.tally('a')).toMatchObject({ passes: 1, kos: 0 });
    expect(l.feed(2).map((i) => i.kind)).toEqual(['bomb', 'boom']);
  });

  it('never shows more than four lines, and mere shoves make room first', () => {
    const l = new RoundLog();
    l.note([{ t: 'goal', team: 0, id: 'a' }], 1, none);
    for (const [x, y] of [['a', 'b'], ['b', 'c'], ['c', 'a'], ['b', 'a'], ['c', 'b']]) l.note([{ t: 'shove', id: x, hit: [y] }], 1.1, none);
    const f = l.feed(1.2);
    expect(f.length).toBe(FEED_MAX);
    expect(f[0].kind).toBe('goal');
  });

  it('gives titles to clear winners only, and one each', () => {
    const l = new RoundLog();
    l.note([], 0, none);
    const ko = (by: string, who: string, at: number): void => {
      l.note([{ t: 'shove', id: by, hit: [who] }], at, none);
      l.note([{ t: 'respawn', id: who }], at + 0.5, none);
    };
    ko('a', 'b', 1);
    expect(awardsOf(l, ['a', 'b', 'c'])).toEqual([{ id: 'ko', title: 'Đẩy khoẻ nhất', note: '1 lần đẩy rơi', player: 'a' }]);
    ko('c', 'b', 3); // now shared
    expect(awardsOf(l, ['a', 'b', 'c'])).toEqual([]);
    expect(remark(l.tally('a'))).toBe('1 lần đẩy rơi');
    expect(remark(l.tally('b'))).toBe('rơi 2 lần');
  });

  it('gives none when the start was missed', () => {
    const l = new RoundLog();
    l.note([{ t: 'goal', team: 0, id: 'a' }], 30, none);
    expect(l.complete).toBe(false);
    expect(awardsOf(l, ['a', 'b'])).toEqual([]);
    l.reset();
    l.note([{ t: 'goal', team: 0, id: 'a' }], 0.1, none);
    expect(awardsOf(l, ['a', 'b']).length).toBe(1);
  });

  it('over whole rounds of every game: falls caused never outnumber falls', () => {
    for (const id of ['collapse', 'stars', 'bomb', 'soccer', 'sweep', 'paint'] as const) {
      const game = new LocalGame(() => 11, 5, id);
      const seen: RoundEvent[] = [];
      for (let k = 0; k < 60 * 150 && game.screen !== 'results'; k++) {
        game.update(1 / 60, () => ({ mx: 0, mz: 0, shove: false, dash: false }));
        seen.push(...game.takeEvents());
        expect(game.hud().feed.length).toBeLessThanOrEqual(FEED_MAX);
      }
      const all = game.ids.map((p) => game.log.tally(p));
      const sum = (f: (t: (typeof all)[number]) => number) => all.reduce((n, t) => n + f(t), 0);
      expect(sum((t) => t.kos), id).toBeLessThanOrEqual(sum((t) => t.falls));
      expect(sum((t) => t.hits), id).toBe(seen.reduce((n, e) => n + (e.t === 'shove' ? e.hit.length : 0), 0));
      expect(sum((t) => t.goals), id).toBe(seen.filter((e) => e.t === 'goal' && e.id !== '').length);
    }
  });
});
