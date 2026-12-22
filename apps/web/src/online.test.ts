import { describe, expect, it } from 'vitest';
import { PartyClient } from '@starlight/party-net';
import { OnlineGame } from './online';
import { createLoopback } from './loopback';
import { SocketLink, type SocketLike } from './socket';

const idle = () => ({ mx: 0, mz: 0, shove: false });

function frames(game: OnlineGame, seconds: number, read = idle): void {
  for (let i = 0; i < seconds * 60; i++) game.update(1 / 60, read);
}

describe('OnlineGame over the in-page loopback', () => {
  it('shows the hub, starts a round when the player is ready, and ends with results', () => {
    const lb = createLoopback({ name: 'An', rttMs: 100, bots: 3, seed: 7 });
    const game = new OnlineGame(lb.client, (f, read) => lb.step(f, read), { roomCode: null, inviteLink: null });
    frames(game, 2);
    expect(game.screen).toBe('hub');
    const hub = game.hub();
    expect(hub.players.some((p) => p.mine && p.name === 'An')).toBe(true);
    expect(hub.canReady).toBe(true);
    expect(hub.canPick).toBe(true);
    const gen0 = game.generation;
    game.ready();
    frames(game, 6);
    expect(['countdown', 'playing']).toContain(game.screen);
    expect(game.generation).toBeGreaterThan(gen0);
    expect(game.bodies.length).toBe(4);
    expect(game.bodies.filter((b) => b.mine).length).toBe(1);
    let sawResults = false;
    for (let i = 0; i < 60 * 130 && !sawResults; i++) {
      game.update(1 / 60, idle);
      if (game.screen === 'results') {
        sawResults = true;
        const r = game.results();
        expect(r.rows.length).toBeGreaterThan(0);
        expect(r.rows.some((x) => x.mine)).toBe(true);
        expect(r.canContinue).toBe(true);
      }
    }
    expect(sawResults).toBe(true);
    // The room goes back to the lobby after a few seconds, but the results stay until the player moves on.
    frames(game, 8);
    expect(game.client.view().phase).toBe('lobby');
    expect(game.screen).toBe('results');
    expect(game.results().rows.length).toBeGreaterThan(0);
    game.toHub();
    expect(game.screen).toBe('hub');
  });

  it('moves the own body at once and reports a ping', () => {
    const lb = createLoopback({ name: 'An', rttMs: 200, bots: 1, seed: 3 });
    const game = new OnlineGame(lb.client, (f, read) => lb.step(f, read), { roomCode: null, inviteLink: null });
    frames(game, 2);
    game.ready();
    for (let i = 0; i < 60 * 12 && game.screen !== 'playing'; i++) game.update(1 / 60, idle);
    expect(game.screen).toBe('playing');
    const before = game.bodies.find((b) => b.mine)!;
    frames(game, 0.3, () => ({ mx: 1, mz: 0, shove: false }));
    const after = game.bodies.find((b) => b.mine)!;
    expect(after.x - before.x).toBeGreaterThan(0.3); // no waiting for the 200 ms round trip
    expect(game.hud().pingMs).not.toBeNull();
  });
});

class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  closed = false;
  send(d: string): void {
    this.sent.push(d);
  }
  close(): void {
    this.closed = true;
  }
}

describe('SocketLink', () => {
  it('says hello on open and reconnects after a drop, with a growing pause', () => {
    const socks: FakeSocket[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    let link!: SocketLink;
    const client = new PartyClient({ name: 'An', now: () => 0, send: (raw) => link.send(raw) });
    link = new SocketLink('ws://x', client, {
      open: () => {
        const s = new FakeSocket();
        socks.push(s);
        return s;
      },
      setTimer: (fn, ms) => timers.push({ fn, ms }) && timers.length,
      clearTimer: () => {},
    });
    link.start();
    socks[0].onopen!();
    expect(JSON.parse(socks[0].sent[0]).t).toBe('hello');
    socks[0].onclose!();
    expect(client.status).toBe('reconnecting');
    expect(timers[0].ms).toBe(400);
    timers[0].fn();
    expect(socks.length).toBe(2);
    socks[1].onclose!(); // never opened
    expect(timers[1].ms).toBe(800);
    timers[1].fn();
    socks[2].onopen!();
    socks[2].onclose!();
    expect(timers[2].ms).toBe(400); // a good connection resets the pause
    link.stop();
    expect(timers.length).toBe(3);
  });

  it('ignores a socket it has already dropped, and does not reconnect after stop', () => {
    const socks: FakeSocket[] = [];
    const timers: (() => void)[] = [];
    const client = new PartyClient({ name: 'An', now: () => 0, send: () => {} });
    const link = new SocketLink('ws://x', client, { open: () => (socks[socks.push(new FakeSocket()) - 1]), setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
    link.start();
    link.stop();
    socks[0].onclose?.();
    expect(timers.length).toBe(0);
    expect(socks[0].closed).toBe(true);
  });
});
