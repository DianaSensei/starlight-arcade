/**
 * Runs a whole party in one process: a PartyRoom, any number of PartyClients, and a simulated network between them,
 * all on one virtual clock. Used by the tests, and handy for trying the netcode without a browser.
 */
import { NO_INPUT, pickFloor, TICK_HZ, type Input } from '@starlight/party-sim';
import { PartyClient } from './client';
import { Pipe, seededRandom, VirtualClock, type LinkOptions } from './netsim';
import { PartyRoom, type RoomOptions } from './room';

/** Chooses a client's keys each tick. `ms` is the virtual time. */
export type Script = (ctx: { client: PartyClient; ms: number; rand: () => number }) => Input;

/** Idle: no keys. */
export const idleScript: Script = () => ({ ...NO_INPUT });

/** A seeded wander: picks a direction, holds it a third of a second or so, shoves now and then; turns back near the rim. */
export function wanderScript(seed: number): Script {
  const rand = seededRandom(seed);
  let until = 0;
  let cur: Input = { ...NO_INPUT };
  return ({ client, ms }) => {
    const me = client.view().bodies.find((b) => b.mine);
    const r = me ? Math.hypot(me.x, me.z) : 0;
    if (me && r > 5.5) {
      // Near the edge: head for the middle.
      cur = { mx: -me.x / r, mz: -me.z / r, shove: false, dash: false };
      until = ms + 300;
    } else if (ms >= until) {
      until = ms + 200 + rand() * 400;
      const a = rand() * Math.PI * 2;
      cur = { mx: Math.sin(a), mz: Math.cos(a), shove: false, dash: false };
    }
    return { ...cur, shove: rand() < 0.04 };
  };
}

export interface Slot {
  /** Connection id of the current connection. */
  connId: string;
  name: string;
  client: PartyClient;
  script: Script;
  frameMs: number;
  nextFrame: number;
  up: Pipe | null;
  down: Pipe | null;
  link: LinkOptions;
  connected: boolean;
  /** Messages the client got and the room got, for counting. */
  received: number;
}

export interface HarnessOptions extends Partial<Pick<RoomOptions, 'lagComp' | 'countdownTicks' | 'resultsTicks' | 'graceTicks'>> {
  seed?: number;
  /** Let rounds have ice and pads (default: plain floors only). */
  floors?: boolean;
}

export class Harness {
  readonly clock = new VirtualClock();
  readonly room: PartyRoom;
  readonly slots: Slot[] = [];
  private readonly rand: () => number;
  private readonly byConn = new Map<string, Slot>();
  private connCounter = 0;
  private tokenCounter = 0;
  private nextServerTick = 0;
  private readonly seedRand: () => number;

  constructor(opts: HarnessOptions = {}) {
    const seed = opts.seed ?? 1;
    this.rand = seededRandom(seed * 7 + 1);
    this.seedRand = seededRandom(seed * 13 + 5);
    this.room = new PartyRoom({
      send: (connId, raw) => this.byConn.get(connId)?.down?.send(raw),
      close: (connId) => this.serverClosed(connId),
      newSeed: () => {
        // Scenario tests judge the netcode on a plain floor (ice and pads would change who falls off), unless asked otherwise.
        for (;;) {
          const seed = Math.floor(this.seedRand() * 4294967296);
          if (opts.floors || pickFloor('collapse', seed) === 'plain') return seed;
        }
      },
      newToken: () => `tok${++this.tokenCounter}`,
      lagComp: opts.lagComp,
      countdownTicks: opts.countdownTicks,
      resultsTicks: opts.resultsTicks,
      graceTicks: opts.graceTicks,
    });
  }

  /** Adds a player on a link. Connects at once (the hello arrives after the link's delay). */
  addClient(name: string, link: LinkOptions, script: Script = idleScript, frameHz = 60, extra: { color?: number; isPublic?: boolean } = {}): Slot {
    const slot: Slot = {
      connId: '',
      name,
      client: null as unknown as PartyClient,
      script,
      frameMs: 1000 / frameHz,
      nextFrame: this.clock.now,
      up: null,
      down: null,
      link,
      connected: false,
      received: 0,
    };
    slot.client = new PartyClient({ name, now: () => this.clock.now, send: (raw) => slot.up?.send(raw), ...extra });
    this.slots.push(slot);
    this.connect(slot);
    return slot;
  }

  /** (Re)opens a slot's connection. */
  connect(slot: Slot): void {
    const connId = `c${++this.connCounter}`;
    slot.connId = connId;
    this.byConn.set(connId, slot);
    slot.up = new Pipe(this.clock, this.rand, slot.link, (raw) => this.room.receive(connId, raw));
    slot.down = new Pipe(this.clock, this.rand, slot.link, (raw) => {
      slot.received++;
      slot.client.receive(raw);
    });
    slot.connected = true;
    this.clock.at(this.clock.now + slot.link.latencyMs, () => {
      if (slot.connId !== connId || !slot.connected) return;
      this.room.open(connId);
      slot.client.onOpen();
    });
  }

  /** The link breaks: each side learns after the one-way delay. */
  sever(slot: Slot): void {
    if (!slot.connected) return;
    const connId = slot.connId;
    slot.connected = false;
    slot.up?.close();
    slot.down?.close();
    const at = this.clock.now + slot.link.latencyMs;
    this.clock.at(at, () => this.room.close(connId));
    this.clock.at(at, () => slot.client.onClose());
  }

  private serverClosed(connId: string): void {
    const slot = this.byConn.get(connId);
    if (slot && slot.connId === connId) this.sever(slot);
  }

  /** Freezes both directions of a link for `ms` (a hiccup: what piled up arrives at once afterwards). */
  stall(slot: Slot, ms: number): void {
    slot.up?.stall(ms);
    slot.down?.stall(ms);
  }

  setLink(slot: Slot, link: LinkOptions): void {
    slot.link = link;
    if (slot.up) slot.up.opts = link;
    if (slot.down) slot.down.opts = link;
  }

  /** Runs the world forward `ms` of virtual time, in 1 ms steps. */
  run(ms: number): void {
    const end = this.clock.now + ms;
    const tickMs = 1000 / TICK_HZ;
    while (this.clock.now < end) {
      this.clock.now += 1;
      this.clock.runDue();
      for (const s of this.slots) {
        s.up?.pump();
        s.down?.pump();
      }
      while (this.clock.now >= this.nextServerTick) {
        this.room.tick();
        this.nextServerTick += tickMs;
      }
      for (const s of this.slots) {
        if (this.clock.now < s.nextFrame) continue;
        s.nextFrame += s.frameMs;
        s.client.update(() => s.script({ client: s.client, ms: this.clock.now, rand: this.rand }));
      }
    }
  }

  /** Runs until `done()` or `maxMs` has passed; returns whether it was met. */
  runUntil(done: () => boolean, maxMs: number): boolean {
    const end = this.clock.now + maxMs;
    while (this.clock.now < end) {
      if (done()) return true;
      this.run(10);
    }
    return done();
  }
}
