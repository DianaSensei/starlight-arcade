import { describe, expect, it } from 'vitest';
import { Harness, wanderScript, type Slot } from './harness';
import { COUNTDOWN_TICKS } from './room';

const GOOD = { latencyMs: 20, jitterMs: 4 };

/** Everyone says ready and the round runs until it is over (or `maxMs`). */
function playRound(h: Harness, maxMs = 150_000): boolean {
  for (const s of h.slots) s.client.setReady(true);
  return h.runUntil(() => h.room.phase === 'results', maxMs);
}

const mine = (s: Slot) => s.client.view().bodies.find((b) => b.mine);

describe('a round on a good link', () => {
  it('goes lobby, countdown, playing, results and back, for two players', () => {
    const h = new Harness({ seed: 1 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    const b = h.addClient('Binh', GOOD, wanderScript(2));
    h.run(500);
    expect(a.client.status).toBe('online');
    expect(b.client.status).toBe('online');
    expect(h.room.phase).toBe('lobby');
    expect(a.client.view().roster.map((r) => r.name)).toEqual(['An', 'Binh']);
    expect(playRound(h)).toBe(true);
    expect(h.room.round!.phase).toBe('over');
    h.run(300);
    expect(a.client.view().phase).toBe('results');
    expect(a.client.view().placements.length).toBe(2);
    h.run(6000);
    expect(h.room.phase).toBe('lobby');
    expect(a.client.view().phase).toBe('lobby');
  });

  it('shows the countdown to clients and starts together', () => {
    const h = new Harness({ seed: 2 });
    const a = h.addClient('An', GOOD);
    const b = h.addClient('Binh', GOOD);
    h.run(500);
    a.client.setReady(true);
    b.client.setReady(true);
    h.run(300);
    expect(h.room.phase).toBe('countdown');
    expect(a.client.view().phase).toBe('countdown');
    expect(a.client.view().leftTicks).toBeGreaterThan(0);
    expect(a.client.view().leftTicks).toBeLessThanOrEqual(COUNTDOWN_TICKS);
    expect(a.client.view().bodies.length).toBe(2);
  });
});

/** Keeps the floor whole so a test about the network is not about falling. */
function pinFloor(h: Harness): void {
  const r = h.room.round;
  if (!r) return;
  for (const t of r.tiles) {
    t.state = 'solid';
    t.timer = 0;
    t.dwell = 0;
  }
}
/** Runs with the floor pinned. */
function runPinned(h: Harness, ms: number): void {
  for (let t = 0; t < ms; t += 10) {
    h.run(10);
    pinFloor(h);
  }
}
const toPlaying = (h: Harness): void => {
  h.run(500); // everyone joins before anyone is ready: the round starts with whoever is in the lobby
  for (const s of h.slots) s.client.setReady(true);
  expect(h.runUntil(() => h.room.phase === 'playing', 20_000)).toBe(true);
};
const idle = { mx: 0, mz: 0, shove: false };
/** How far a client's picture of every body is from the server's right now. */
function worstError(h: Harness): number {
  const r = h.room.round!;
  let worst = 0;
  for (const s of h.slots) {
    for (const b of s.client.view().bodies) {
      const sb = r.bodies.find((x) => x.id === b.id);
      if (sb) worst = Math.max(worst, Math.hypot(b.x - sb.x, b.z - sb.z));
    }
  }
  return worst;
}
/** Stop everyone and wait until the pictures settle. */
function settle(h: Harness): number {
  for (const s of h.slots) s.script = () => idle;
  runPinned(h, 2500);
  return worstError(h);
}

describe('latency and jitter', () => {
  for (const [label, link] of [
    ['100 ms', { latencyMs: 50, jitterMs: 10 }],
    ['200 ms', { latencyMs: 100, jitterMs: 30 }],
    ['400 ms with big jitter', { latencyMs: 200, jitterMs: 120 }],
  ] as const) {
    it(`keeps the own body responsive and converges, ${label} round trip`, () => {
      const h = new Harness({ seed: 3 });
      const a = h.addClient('An', link, wanderScript(1));
      h.addClient('Binh', { latencyMs: 15, jitterMs: 3 }, wanderScript(2));
      toPlaying(h);
      for (let i = 0; i < 40; i++) runPinned(h, 100);
      // Own body: the predicted position moves at once (before any server word could have come back).
      expect(a.client.stats.reconciles).toBeGreaterThan(20);
      expect(settle(h)).toBeLessThan(0.06);
      expect(a.client.stats.hardSnaps).toBeLessThan(a.client.stats.reconciles * 0.2);
    });
  }

  it('moves the own body on the very next client tick, without waiting for the server', () => {
    const h = new Harness({ seed: 4 });
    const a = h.addClient('An', { latencyMs: 150, jitterMs: 0 }, () => idle);
    h.addClient('Binh', { latencyMs: 150, jitterMs: 0 }, () => idle);
    toPlaying(h);
    runPinned(h, 500);
    const x0 = mine(a)!.x;
    const z0 = mine(a)!.z;
    a.script = () => ({ mx: 1, mz: 0, shove: false });
    h.run(70); // two client ticks, far less than the 150 ms the server's answer takes
    const b = mine(a)!;
    expect(Math.hypot(b.x - x0, b.z - z0)).toBeGreaterThan(0.01);
  });
});

describe('stalls and bursts', () => {
  it('survives a 1.5 s freeze on one link and converges afterwards', () => {
    const h = new Harness({ seed: 5 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 2000);
    h.stall(a, 1500);
    runPinned(h, 1700);
    const during = a.client.view();
    expect(during.bodies.every((b) => Number.isFinite(b.x) && Number.isFinite(b.z))).toBe(true);
    runPinned(h, 1500);
    expect(settle(h)).toBeLessThan(0.06);
    expect(h.room.stats.inputsMerged + h.room.stats.inputsStarved).toBeGreaterThan(0);
  });

  it('never shows another body flying off while the link is frozen', () => {
    const h = new Harness({ seed: 6 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 1500);
    const before = a.client.view().bodies.find((b) => !b.mine)!;
    h.stall(a, 2000);
    let farthest = 0;
    for (let i = 0; i < 16; i++) {
      runPinned(h, 100);
      const b = a.client.view().bodies.find((x) => !x.mine)!;
      farthest = Math.max(farthest, Math.hypot(b.x - before.x, b.z - before.z));
    }
    // During the freeze (1.6 of its 2 s) it may carry on for the extrapolation limit and the snapshots already in
    // hand (about a fifth of a second each at running speed), then it holds still.
    expect(farthest).toBeLessThan(5.5 * 0.2 + 5.5 * 0.2 + 0.8);
  });
});

describe('a datagram-style link (reordering, duplicates, loss)', () => {
  it('keeps going and converges', () => {
    const h = new Harness({ seed: 7 });
    const link = { latencyMs: 60, jitterMs: 80, ordered: false, duplicateRate: 0.1, dropRate: 0.05 } as const;
    h.addClient('An', link, wanderScript(1));
    h.addClient('Binh', link, wanderScript(2));
    toPlaying(h);
    for (let i = 0; i < 30; i++) runPinned(h, 100);
    expect(settle(h)).toBeLessThan(0.08);
    expect(h.room.stats.inputsDuplicate).toBeGreaterThan(0);
  });
});

describe('dropped connections', () => {
  it('lets a player come back to the same body within the grace period', () => {
    const h = new Harness({ seed: 8 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 1000);
    const id = a.client.me;
    h.sever(a);
    runPinned(h, 2000);
    expect(a.client.status).toBe('reconnecting');
    expect(h.room.players.get(id!)!.connId).toBeNull();
    h.connect(a);
    runPinned(h, 600);
    expect(a.client.status).toBe('online');
    expect(a.client.me).toBe(id);
    expect(h.room.players.get(id!)!.connId).toBe(a.connId);
    runPinned(h, 1500);
    expect(settle(h)).toBeLessThan(0.06);
  });

  it('drops a player who stays away longer than the grace period; the round goes on', () => {
    const h = new Harness({ seed: 9 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    const b = h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 500);
    const id = a.client.me!;
    h.sever(a);
    runPinned(h, 6500);
    expect(h.room.players.get(id)!.gone).toBe(true);
    expect(h.room.phase).toBe('playing');
    expect(b.client.view().roster.find((r) => r.id === id)!.away).toBe(true);
    h.connect(a);
    runPinned(h, 600);
    expect(a.client.me).not.toBe(id); // the old seat is gone: a new player, watching
    expect(a.client.view().spectator).toBe(true);
  });

  it('removes a lobby player who disconnects and never returns', () => {
    const h = new Harness({ seed: 10 });
    const a = h.addClient('An', GOOD);
    h.addClient('Binh', GOOD);
    h.run(500);
    h.sever(a);
    h.run(6000);
    expect(h.room.players.size).toBe(1);
  });
});

describe('joining and leaving', () => {
  it('lets a late joiner watch, then play from the next round', () => {
    const h = new Harness({ seed: 11 });
    h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    const c = h.addClient('Chi', GOOD);
    runPinned(h, 800);
    expect(c.client.view().spectator).toBe(true);
    expect(c.client.view().bodies.length).toBe(2);
    expect(c.client.view().bodies.some((b) => b.mine)).toBe(false);
    expect(h.runUntil(() => h.room.phase === 'results', 150_000)).toBe(true);
    expect(h.runUntil(() => h.room.phase === 'lobby', 10_000)).toBe(true);
    h.run(300);
    expect(c.client.view().spectator).toBe(false);
    for (const s of h.slots) s.client.setReady(true);
    expect(h.runUntil(() => h.room.phase === 'playing', 20_000)).toBe(true);
    expect(h.room.round!.bodies.length).toBe(3);
  });

  it('refuses a ninth player a seat but lets them watch', () => {
    const h = new Harness({ seed: 12 });
    for (let k = 0; k < 9; k++) h.addClient(`P${k}`, GOOD);
    h.run(800);
    const roster = h.slots[0].client.view().roster;
    expect(roster.length).toBe(9);
    expect(roster.filter((r) => !r.spectator).length).toBe(8);
  });
});

describe('a hidden tab', () => {
  it('is waited for briefly, then dropped; coming back in time costs nothing', () => {
    const h = new Harness({ seed: 13 });
    const a = h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 500);
    a.client.setAway(true);
    runPinned(h, 2000);
    expect(h.room.players.get(a.client.me!)!.away).toBe(true);
    a.client.setAway(false);
    runPinned(h, 800);
    expect(h.room.players.get(a.client.me!)!.away).toBe(false);
    a.client.setAway(true);
    runPinned(h, 6000);
    expect(h.room.players.get(a.client.me!)?.gone ?? true).toBe(true);
  });
});

describe('hostile or broken input', () => {
  it('shrugs off garbage and a flood without hurting the other players', () => {
    const h = new Harness({ seed: 14 });
    h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    toPlaying(h);
    runPinned(h, 500);
    h.room.open('evil');
    for (const junk of ['', '{', 'null', '[]', '{"t":"input"}', '{"t":"input","ins":[],"seen":0}', '{"t":"hello","v":1,"name":5}', 'x'.repeat(5000), '{"t":"input","ins":[{"seq":-1,"mx":0,"mz":0}],"seen":0}']) h.room.receive('evil', junk);
    for (let i = 0; i < 400; i++) h.room.receive('evil', '{"t":"ping","c":1}');
    expect(h.room.stats.rejected).toBeGreaterThan(5);
    expect(h.room.stats.rateLimited).toBeGreaterThan(40);
    expect(h.room.connectionCount).toBe(2); // the flooder was cut off
    runPinned(h, 1000);
    expect(h.room.phase).toBe('playing');
    expect(settle(h)).toBeLessThan(0.06);
  });

  it('refuses a client with another protocol version', () => {
    const h = new Harness({ seed: 15 });
    const sent: string[] = [];
    const h2 = new Harness({ seed: 15 });
    h2.room.open('old');
    // Not through the harness link: talk to the room directly.
    const room = h2.room;
    room.receive('old', JSON.stringify({ t: 'hello', v: 999, name: 'x' }));
    expect(room.players.size).toBe(0);
    void sent;
    void h;
  });
});

describe('repeatability', () => {
  it('gives the same round and the same traffic twice', () => {
    const run = () => {
      const h = new Harness({ seed: 21 });
      h.addClient('An', { latencyMs: 70, jitterMs: 40 }, wanderScript(1));
      h.addClient('Binh', { latencyMs: 30, jitterMs: 10 }, wanderScript(2));
      h.addClient('Chi', { latencyMs: 120, jitterMs: 60 }, wanderScript(3));
      toPlaying(h);
      h.stall(h.slots[2], 700);
      h.run(8000);
      return JSON.stringify({ round: h.room.round, stats: h.room.stats, tick: h.room.tickNo, rx: h.slots.map((s) => s.received) });
    };
    expect(run()).toBe(run());
  });
});

describe('round start', () => {
  it('does not replay inputs sent in the lobby on the new round', () => {
    for (const rtt of [{ latencyMs: 10, jitterMs: 2 }, { latencyMs: 100, jitterMs: 30 }]) {
      const h = new Harness({ seed: 5 });
      const a = h.addClient('An', rtt, wanderScript(1));
      h.addClient('Binh', GOOD, wanderScript(2));
      h.run(500);
      for (const s of h.slots) s.client.setReady(true);
      h.runUntil(() => h.room.phase === 'playing', 20_000);
      let worst = 0;
      for (let i = 0; i < 60; i++) {
        h.run(33);
        const b = mine(a)!;
        const srv = h.room.round!.bodies.find((x) => x.id === b.id)!;
        worst = Math.max(worst, Math.hypot(b.x - srv.x, b.z - srv.z));
      }
      // The client runs ahead of the server by about one trip, never by a whole lobby's worth of walking.
      expect(worst).toBeLessThan(2);
      expect(a.client.stats.maxCorrection).toBeLessThan(2);
    }
  });
});
