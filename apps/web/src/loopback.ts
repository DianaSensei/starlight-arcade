import type { Input } from '@starlight/party-sim';
import { Harness, wanderScript, type Slot } from '@starlight/party-net';

/**
 * A whole party in this page: a PartyRoom, computer players, and a simulated link of the chosen ping between the room
 * and the human's PartyClient. For feeling the netcode at 100, 200, 400 ms without a server.
 */
export function createLoopback(opts: { name: string; rttMs: number; bots: number; seed: number }) {
  const h = new Harness({ seed: opts.seed, floors: true });
  let read: () => Input = () => ({ mx: 0, mz: 0, shove: false, dash: false });
  const human = h.addClient(opts.name, { latencyMs: opts.rttMs / 2, jitterMs: Math.max(1, opts.rttMs * 0.08) }, () => read());
  const bots: Slot[] = [];
  // The computer players join after the human, so the human is the host and may choose the game.
  const addBots = () => {
    for (let k = 0; k < opts.bots; k++) bots.push(h.addClient(`Bot ${k + 1}`, { latencyMs: 12, jitterMs: 3 }, wanderScript(opts.seed + k + 1)));
  };
  return {
    client: human.client,
    harness: h,
    /** What the computer players are called. */
    botNames: new Set(Array.from({ length: opts.bots }, (_, k) => `Bot ${k + 1}`)) as ReadonlySet<string>,
    /** Moves the whole party forward by one frame of real time. */
    step(frameSec: number, readKeys: () => Input): void {
      read = readKeys;
      h.run(Math.min(100, Math.max(0, frameSec * 1000)));
      // The computer players say ready once the human is in the room (or the round would start without them), and again after every round.
      if (human.client.status !== 'online') return;
      if (bots.length === 0 && opts.bots > 0) addBots();
      for (const b of bots) {
        const me = b.client.view().roster.find((r) => r.id === b.client.me);
        if (me && !me.ready && b.client.view().phase === 'lobby') b.client.setReady(true);
      }
    },
  };
}
