import { describe, expect, it } from 'vitest';
import { STAR_START, sweepBars } from '@starlight/party-sim';
import { Harness, wanderScript } from './harness';
import { parseClientMessage, parseServerMessage } from './protocol';

const GOOD = { latencyMs: 20, jitterMs: 4 };

/** Who joined first is up to the jitter, so ask the room instead of assuming. */
const hostOf = (h: Harness) => h.slots.find((s) => s.client.view().host)!;
const guestOf = (h: Harness) => h.slots.find((s) => !s.client.view().host)!;

describe('choosing the game', () => {
  it('the first player is the host and can choose; the room says so to everyone', () => {
    const h = new Harness({ seed: 1 });
    const a = h.addClient('An', GOOD);
    const b = h.addClient('Binh', GOOD);
    h.run(600);
    expect(a.client.view().host !== b.client.view().host).toBe(true);
    expect(a.client.view().game).toBe('collapse');
    hostOf(h).client.pickGame('stars');
    h.run(400);
    expect(h.room.game).toBe('stars');
    expect(a.client.view().game).toBe('stars');
    expect(b.client.view().game).toBe('stars');
  });

  it('ignores a pick from anyone else, in any phase but the lobby, and unknown games', () => {
    const h = new Harness({ seed: 2 });
    const a = h.addClient('An', GOOD);
    const b = h.addClient('Binh', GOOD);
    h.run(600);
    guestOf(h).client.pickGame('sweep');
    h.run(1500);
    expect(h.room.game).toBe('collapse'); // not the host
    expect(b.client.view().game).toBe('collapse');
    a.client.setReady(true);
    b.client.setReady(true);
    h.runUntil(() => h.room.phase === 'countdown', 5000);
    hostOf(h).client.pickGame('stars');
    h.run(300);
    expect(h.room.game).toBe('collapse'); // countdown already
    expect(parseClientMessage(JSON.stringify({ t: 'pick', game: 'chess' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'pick' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'pick', game: 'sweep' }))).toEqual({ t: 'pick', game: 'sweep' });
  });

  it('changing the game makes everyone say ready again', () => {
    const h = new Harness({ seed: 3 });
    const a = h.addClient('An', GOOD);
    const b = h.addClient('Binh', GOOD);
    h.run(500);
    guestOf(h).client.setReady(true);
    h.run(300);
    expect(a.client.view().roster.some((r) => r.ready)).toBe(true);
    hostOf(h).client.pickGame('sweep');
    h.run(400);
    expect(b.client.view().game).toBe('sweep');
    expect(b.client.view().roster.every((r) => !r.ready)).toBe(true);
  });

  it('a choice made before the host has joined still lands once it is the host', () => {
    const h = new Harness({ seed: 4 });
    const a = h.addClient('An', GOOD);
    a.client.pickGame('sweep'); // before the welcome
    h.run(1000);
    expect(h.room.game).toBe('sweep');
  });

  it('the host passes to the next player when the host leaves for good', () => {
    const h = new Harness({ seed: 5, graceTicks: 10 });
    h.addClient('An', GOOD);
    h.addClient('Binh', GOOD);
    h.run(600);
    const host = hostOf(h);
    const other = guestOf(h);
    h.sever(host);
    h.run(2000);
    expect(other.client.view().host).toBe(true);
  });
});

describe('a round of each game over the network', () => {
  for (const game of ['collapse', 'stars', 'sweep'] as const) {
    it(`${game}: plays through, everyone sees the same game, results come`, () => {
      const h = new Harness({ seed: 6 });
      h.addClient('An', GOOD, wanderScript(1));
      h.addClient('Binh', GOOD, wanderScript(2));
      h.addClient('Chi', { latencyMs: 80, jitterMs: 15 }, wanderScript(3));
      h.run(600);
      const a = hostOf(h);
      const b = guestOf(h);
      a.client.pickGame(game);
      h.run(400);
      for (const s of h.slots) s.client.setReady(true);
      expect(h.runUntil(() => h.room.phase === 'playing', 20_000)).toBe(true);
      h.run(1000);
      const v = b.client.view();
      expect(v.game).toBe(game);
      expect(v.bodies.length).toBe(3);
      if (game === 'stars') {
        expect(v.stars.length).toBeGreaterThanOrEqual(STAR_START - 1);
        expect(v.bodies.every((x) => typeof x.score === 'number')).toBe(true);
      } else expect(v.stars.length).toBe(0);
      if (game === 'sweep') {
        // The bars as a client would draw them are within a few ticks of where the server has them.
        const server = sweepBars(h.room.round!.tick)[0].angle;
        const drawn = sweepBars(Math.max(0, v.roundTick))[0].angle;
        expect(Math.abs(drawn - server)).toBeLessThan(0.6);
      }
      expect(h.runUntil(() => h.room.phase === 'results', 150_000)).toBe(true);
      h.run(400);
      expect(a.client.view().placements.length).toBe(3);
      expect(a.client.view().placements.some((p) => p.place === 1)).toBe(true);
    });
  }

  it('stars on the wire: a client sees scores rise', () => {
    const h = new Harness({ seed: 8 });
    h.addClient('An', GOOD, wanderScript(4));
    h.addClient('Binh', GOOD, wanderScript(5));
    h.run(600);
    const a = hostOf(h);
    a.client.pickGame('stars');
    h.run(400);
    for (const s of h.slots) s.client.setReady(true);
    h.runUntil(() => h.room.phase === 'results', 150_000);
    h.run(300);
    const total = a.client.view().bodies.reduce((x, y) => x + y.score, 0);
    expect(total).toBeGreaterThan(0);
  });
});

describe('protocol', () => {
  it('a server snapshot without the new fields is refused', () => {
    const snap = { t: 'snap', tick: 1, phase: 'lobby', left: 0, ack: 0, roster: [], bodies: [], tiles: [], ev: [] };
    expect(parseServerMessage(JSON.stringify(snap))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2], items: [1, 2, 3], rev: [0, 0, 0], map: [0, 0], cup: [0, 0] }))).not.toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2], items: [1, 2], rev: [0, 0, 0], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2] }))).toBeNull(); // items missing
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1], items: [], rev: [0, 0, 0], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'chess', rt: 0, stars: [], items: [], rev: [0, 0, 0], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [], items: [] }))).toBeNull(); // rev missing
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [], items: [], rev: [0, 0, 0] }))).toBeNull(); // map missing
  });
});
