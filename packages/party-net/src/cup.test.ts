import { describe, expect, it } from 'vitest';
import { GAME_IDS } from '@starlight/party-sim';
import { Harness } from './harness';
import { parseClientMessage } from './protocol';

const GOOD = { latencyMs: 20, jitterMs: 4 };
const idle = () => ({ mx: 0, mz: 0, shove: false, dash: false });

describe('cup', () => {
  it('only accepts 0, 3 or 5 rounds', () => {
    for (const rounds of [0, 3, 5]) expect(parseClientMessage(JSON.stringify({ t: 'cup', rounds }))).toEqual({ t: 'cup', rounds });
    for (const rounds of [1, 4, -3, 'x', 2.5]) expect(parseClientMessage(JSON.stringify({ t: 'cup', rounds }))).toBeNull();
  });

  it('goes through its rounds with the games in turn, adds up points, and starts over', () => {
    const h = new Harness({ seed: 7, resultsTicks: 30 });
    const a = h.addClient('An', GOOD, idle as never, 60);
    h.run(200);
    const b = h.addClient('Binh', GOOD, idle as never, 60);
    h.run(300);
    // A non-host cannot set it, the host can.
    b.client.setCup(3);
    h.run(300);
    expect(h.room.cupTotal).toBe(0);
    a.client.setCup(3);
    h.run(300);
    expect(h.room.cupTotal).toBe(3);
    const games: string[] = [];
    for (let k = 0; k < 3; k++) {
      expect(h.room.cupDone).toBe(k);
      games.push(h.room.game);
      a.client.setReady(true);
      b.client.setReady(true);
      h.runUntil(() => h.room.phase === 'results', 200000);
      expect(h.room.cupDone).toBe(k + 1);
      h.run(300);
      const pts = a.client.view().roster.map((r) => r.pts);
      const sum = pts.reduce((x, y) => x + y, 0);
      expect(sum).toBeGreaterThanOrEqual((k + 1) * 3); // 2 players: 2 + 1 a round, or 2 + 2 when they tie
      expect(sum).toBeLessThanOrEqual((k + 1) * 4);
      h.runUntil(() => h.room.phase === 'lobby', 20000);
    }
    expect(games).toEqual(GAME_IDS.slice(0, 3));
    // Over: the next round starts a fresh cup (still 3 rounds, nothing counted).
    h.run(300);
    expect(h.room.cupDone).toBe(0);
    expect(a.client.view().roster.every((r) => r.pts === 0)).toBe(true);
    expect(h.room.game).toBe(GAME_IDS[3]);
  });

  it('keeps the host from choosing a game or changing the cup in the middle of one', () => {
    const h = new Harness({ seed: 8, resultsTicks: 30 });
    const a = h.addClient('An', GOOD, idle as never, 60);
    h.run(200);
    const b = h.addClient('Binh', GOOD, idle as never, 60);
    h.run(500);
    a.client.setCup(5);
    h.run(300);
    a.client.setReady(true);
    b.client.setReady(true);
    h.runUntil(() => h.room.phase === 'lobby' && h.room.cupDone === 1, 200000);
    const next = h.room.game;
    a.client.pickGame(next === 'stars' ? 'sweep' : 'stars');
    a.client.setCup(0);
    h.run(120);
    expect(h.room.game).toBe(next);
    expect(h.room.cupTotal).toBe(5);
  });
});
