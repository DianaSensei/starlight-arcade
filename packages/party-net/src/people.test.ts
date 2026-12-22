import { describe, expect, it } from 'vitest';
import { Harness, wanderScript } from './harness';
import { parseClientMessage, parseServerMessage } from './protocol';

const GOOD = { latencyMs: 20, jitterMs: 2 };

/** Plays one round to its end and back to the lobby. */
function playRound(h: Harness): void {
  for (const s of h.slots) s.client.setReady(true);
  expect(h.runUntil(() => h.room.phase === 'results', 200000)).toBe(true);
  h.runUntil(() => h.room.phase === 'lobby', 20000);
  h.run(1500);
}

describe('records of the people in a room', () => {
  it('counts rounds, wins and streaks the same for everybody', () => {
    const h = new Harness({ seed: 3, resultsTicks: 30 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    const b = h.addClient('Binh', GOOD, wanderScript(2));
    const c = h.addClient('Chi', GOOD, wanderScript(3));
    h.run(1500);
    const wins = new Map<string, { wins: number; streak: number }>(h.slots.map((s) => [s.client.me!, { wins: 0, streak: 0 }]));
    for (let k = 1; k <= 3; k++) {
      for (const s of h.slots) s.client.setReady(true);
      expect(h.runUntil(() => a.client.view().phase === 'results', 200000)).toBe(true);
      const places = a.client.view().placements;
      const decided = places.some((p) => p.place > 1);
      for (const p of places) {
        const w = wins.get(p.id)!;
        const won = decided && p.place === 1;
        w.wins += won ? 1 : 0;
        w.streak = won ? w.streak + 1 : 0;
      }
      h.runUntil(() => h.room.phase === 'lobby', 20000);
      h.run(1500);
      for (const viewer of [a, b, c]) {
        const seen = viewer.client.view().people;
        for (const [id, w] of wins) expect(seen.get(id)).toMatchObject({ rounds: k, wins: w.wins, streak: w.streak });
      }
    }
  });

  it('tells a newcomer at once, and keeps the record of somebody who reconnects', () => {
    const h = new Harness({ seed: 5, resultsTicks: 30 });
    const a = h.addClient('An', GOOD, wanderScript(4));
    h.addClient('Binh', GOOD, wanderScript(5));
    h.run(1500);
    playRound(h);
    const c = h.addClient('Chi', GOOD);
    h.run(200);
    expect(c.client.view().people.get(a.client.me!)?.rounds).toBe(1);
    h.sever(a);
    h.run(500);
    h.connect(a);
    h.run(1500);
    expect(a.client.view().people.get(a.client.me!)?.rounds).toBe(1);
  });

  it('does not count a round played alone', () => {
    const h = new Harness({ seed: 6, resultsTicks: 30 });
    const a = h.addClient('An', GOOD, wanderScript(4));
    h.run(500);
    a.client.pickGame('stars');
    h.run(300);
    playRound(h);
    expect(a.client.view().people.get(a.client.me!)).toMatchObject({ rounds: 0, wins: 0, streak: 0 });
  });

  it('shows how far away everybody is, without a message for every ping', () => {
    const h = new Harness({ seed: 8 });
    const a = h.addClient('An', { latencyMs: 10, jitterMs: 1 });
    const b = h.addClient('Binh', { latencyMs: 90, jitterMs: 1 });
    h.run(6000);
    const seen = a.client.view().people;
    expect(seen.get(b.client.me!)?.pingMs).toBeGreaterThan(150);
    expect(seen.get(b.client.me!)?.pingMs).toBeLessThan(260);
    expect(seen.get(a.client.me!)?.pingMs).toBeLessThan(80);
    const before = a.received;
    const snaps = h.room.stats.snapshotsSent;
    h.run(10000);
    // Steady links: what comes in is the snapshots (shared by two clients) and one pong a second.
    expect(a.received - before - (h.room.stats.snapshotsSent - snaps) / 2).toBeLessThan(14);
  });

  it('refuses garbage', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'ping', c: 1, rtt: 1e9 }))).toEqual({ t: 'ping', c: 1, rtt: 2000 });
    expect(parseClientMessage(JSON.stringify({ t: 'ping', c: 1, rtt: 'x' }))).toEqual({ t: 'ping', c: 1 });
    expect(parseServerMessage(JSON.stringify({ t: 'people', list: [['p1', 1, 2, 0, 30]] }))).not.toBeNull();
    for (const list of [null, [['p1', 1, 2, 0]], [[1, 1, 2, 0, 3]], [['p1', 1, 2, 0, 'x']]]) expect(parseServerMessage(JSON.stringify({ t: 'people', list }))).toBeNull();
  });
});
