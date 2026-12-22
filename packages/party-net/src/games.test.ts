import { describe, expect, it } from 'vitest';
import { GAME_IDS, KICK_RANGE, NO_INPUT, STAR_START, sweepBars } from '@starlight/party-sim';
import { Harness, wanderScript, type Script } from './harness';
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
  for (const game of GAME_IDS) {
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

  it('bomb on the wire: every client sees the same holder and a fuse that burns down', () => {
    const h = new Harness({ seed: 9 });
    for (const name of ['An', 'Binh', 'Chi']) h.addClient(name, GOOD);
    h.run(600);
    hostOf(h).client.pickGame('bomb');
    h.run(400);
    for (const s of h.slots) s.client.setReady(true);
    expect(h.runUntil(() => (h.room.round?.bodies.some((b) => b.carry) ?? false), 20_000)).toBe(true);
    h.run(700);
    const holder = h.room.round!.bodies.find((b) => b.carry)!.id;
    for (const s of h.slots) {
      const v = s.client.view();
      expect(v.bodies.filter((b) => b.carry).map((b) => b.id)).toEqual([holder]);
      expect(Math.abs(v.bombLeft - h.room.round!.bomb.fuse)).toBeLessThan(4);
    }
  });

  it('paint on the wire: a client sees every tile in the colour the room has it, and the counts match', () => {
    const h = new Harness({ seed: 10, floors: true });
    h.addClient('An', GOOD, wanderScript(1));
    h.addClient('Binh', GOOD, wanderScript(2));
    h.run(600);
    hostOf(h).client.pickGame('paint');
    h.run(400);
    for (const s of h.slots) s.client.setReady(true);
    expect(h.runUntil(() => h.room.phase === 'results', 150_000)).toBe(true);
    h.run(300);
    const round = h.room.round!;
    const v = h.slots[0].client.view();
    expect(v.tiles.map((t) => [t.owner, t.kind, t.state])).toEqual(round.tiles.map((t) => [t.owner, t.kind, t.state]));
    expect(v.bodies.map((b) => b.score)).toEqual(round.bodies.map((b) => round.tiles.filter((t) => t.owner === round.bodies.indexOf(b)).length));
    expect(v.bodies.some((b) => b.score > 0)).toBe(true);
  });

  describe('football on the wire', () => {
    /** Runs up behind the ball and kicks it at the goal; `at` is when the key went down (virtual ms). */
    const striker = (kicked: { at: number }): Script => ({ client, ms }) => {
      const v = client.view();
      const me = v.bodies.find((b) => b.mine);
      if (!me || !v.ball || v.phase !== 'playing' || kicked.at > 0) return { ...NO_INPUT };
      const dx = v.ball.x - me.x;
      const dz = v.ball.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d < KICK_RANGE - 0.2) kicked.at = ms;
      return { mx: dx / d, mz: dz / d, shove: d < KICK_RANGE - 0.2, dash: false };
    };
    const kickOff = (h: Harness) => {
      h.run(800);
      hostOf(h).client.pickGame('soccer');
      h.run(600);
      for (const s of h.slots) s.client.setReady(true);
      expect(h.runUntil(() => h.room.phase === 'playing', 20_000)).toBe(true);
    };

    it('at 100 ms ping the own kick answers at once and ends up where the server has it', () => {
      for (let seed = 11; seed < 17; seed++) {
        const h = new Harness({ seed });
        const kicked = { at: 0 };
        const a = h.addClient('An', { latencyMs: 50, jitterMs: 5 }, striker(kicked));
        h.addClient('Binh', GOOD, () => ({ ...NO_INPUT, mz: h.room.round && h.room.round.tick < 25 ? 1 : 0 })); // steps out of the way
        kickOff(h);
        expect(h.runUntil(() => kicked.at > 0, 10_000)).toBe(true);
        h.run(17); // one frame later
        const seen = a.client.view().ball!;
        const server = h.room.round!.match!.ball;
        expect(Math.hypot(seen.vx, seen.vz)).toBeGreaterThan(10);
        expect(Math.hypot(server.vx, server.vz)).toBeLessThan(8); // the server does not even know yet
        // It keeps going forward on the screen: no snap back when the server's word arrives.
        let last = seen;
        let back = 0;
        for (let k = 0; k < 20; k++) {
          h.run(17);
          const b = a.client.view().ball!;
          back = Math.max(back, -((b.x - last.x) * Math.sign(seen.vx)));
          if (Math.abs(b.x) > 5) break; // off the boards or in the net
          last = b;
        }
        expect(back).toBeLessThan(0.08);
        h.run(1000);
        const v = a.client.view();
        const now = h.room.round!.match!.ball;
        expect(Math.hypot(v.ball!.x - now.x, v.ball!.z - now.z)).toBeLessThan(0.3);
      }
    });

    it('everyone sees the same score, teams and ball, someone watching too', () => {
      const h = new Harness({ seed: 21 });
      const kicked = { at: 0 };
      h.addClient('An', GOOD, striker(kicked));
      h.addClient('Binh', { latencyMs: 60, jitterMs: 10 });
      h.addClient('Chi', GOOD);
      kickOff(h);
      const late = h.addClient('Dung', GOOD);
      expect(h.runUntil(() => h.room.round!.match!.goals.some((g) => g > 0), 20_000)).toBe(true);
      h.run(400);
      const round = h.room.round!;
      for (const s of h.slots) {
        const v = s.client.view();
        expect(v.goals).toEqual(round.match!.goals);
        expect(v.bodies.map((b) => b.team)).toEqual(round.bodies.map((b) => b.team));
      }
      expect(late.client.view().spectator).toBe(true);
      // After the kick-off the ball lies still in the middle for all of them.
      h.run(2500);
      for (const s of h.slots) expect(Math.hypot(s.client.view().ball!.x - round.match!.ball.x, s.client.view().ball!.z - round.match!.ball.z)).toBeLessThan(0.1);
    });
  });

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
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2], items: [1, 2, 3], rev: [0, 0, 0], bomb: 0, ball: [], goals: [], map: [0, 0], cup: [0, 0] }))).not.toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2], items: [1, 2], rev: [0, 0, 0], bomb: 0, ball: [], goals: [], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1, 2] }))).toBeNull(); // items missing
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [1], items: [], rev: [0, 0, 0], bomb: 0, ball: [], goals: [], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'chess', rt: 0, stars: [], items: [], rev: [0, 0, 0], bomb: 0, ball: [], goals: [], map: [0, 0], cup: [0, 0] }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [], items: [] }))).toBeNull(); // rev missing
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [], items: [], rev: [0, 0, 0], bomb: 0, ball: [], goals: [] }))).toBeNull(); // map missing
    expect(parseServerMessage(JSON.stringify({ ...snap, game: 'stars', rt: 0, stars: [], items: [], rev: [0, 0, 0], map: [0, 0], cup: [0, 0] }))).toBeNull(); // bomb missing
  });
});
