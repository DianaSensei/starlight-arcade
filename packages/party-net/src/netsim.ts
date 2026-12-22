/**
 * A network in a box, for tests. Everything runs on a virtual clock the test advances, so minutes of play take
 * milliseconds and every run is repeatable from a seed.
 *
 * A WebSocket is TCP: messages arrive in order, and a bad link shows up as a stall followed by a burst of everything
 * that piled up. `ordered: true` (the default) models that. `ordered: false` models a datagram link (reordering,
 * duplicates, losses), which the protocol must also survive even though a WebSocket would not produce them.
 */
import { nextRandom } from '@starlight/party-sim';

export class VirtualClock {
  /** Milliseconds. */
  now = 0;
  private timers: { at: number; seq: number; fn: () => void }[] = [];
  private seq = 0;

  /** Runs `fn` once the clock reaches `at`. */
  at(at: number, fn: () => void): void {
    this.timers.push({ at, seq: this.seq++, fn });
  }

  /** Runs the timers that are due. */
  runDue(): void {
    for (;;) {
      const due = this.timers.filter((t) => t.at <= this.now).sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!due) return;
      this.timers.splice(this.timers.indexOf(due), 1);
      due.fn();
    }
  }
}

/** A seeded random source returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    const r = nextRandom(s);
    s = r.state;
    return r.value;
  };
}

export interface LinkOptions {
  /** One-way delay, ms. */
  latencyMs: number;
  /** Extra random delay, 0..jitterMs. */
  jitterMs?: number;
  /** In order, like TCP (default true). False lets messages overtake each other. */
  ordered?: boolean;
  /** Chance a message is delivered twice (datagram links only). */
  duplicateRate?: number;
  /** Chance a message is lost (datagram links only). */
  dropRate?: number;
}

/** One direction of a connection. */
export class Pipe {
  private queue: { at: number; seq: number; raw: string }[] = [];
  private seq = 0;
  private lastAt = 0;
  private stalledUntil = 0;
  closed = false;
  sent = 0;
  delivered = 0;

  constructor(
    private readonly clock: VirtualClock,
    private readonly rand: () => number,
    public opts: LinkOptions,
    private readonly deliver: (raw: string) => void,
  ) {}

  send(raw: string): void {
    if (this.closed) return;
    this.sent++;
    const o = this.opts;
    const ordered = o.ordered !== false;
    if (!ordered && o.dropRate && this.rand() < o.dropRate) return;
    const copies = !ordered && o.duplicateRate && this.rand() < o.duplicateRate ? 2 : 1;
    for (let c = 0; c < copies; c++) {
      let at = this.clock.now + o.latencyMs + (o.jitterMs ? this.rand() * o.jitterMs : 0);
      at = Math.max(at, this.stalledUntil);
      if (ordered) {
        at = Math.max(at, this.lastAt);
        this.lastAt = at;
      }
      this.queue.push({ at, seq: this.seq++, raw });
    }
    if (!ordered) this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
  }

  /** Freezes delivery for `ms`: what is sent meanwhile, and what is in flight, arrives together when it ends. */
  stall(ms: number): void {
    this.stalledUntil = Math.max(this.stalledUntil, this.clock.now + ms);
    for (const q of this.queue) q.at = Math.max(q.at, this.stalledUntil);
    this.lastAt = Math.max(this.lastAt, this.stalledUntil);
    this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
  }

  /** Delivers everything due. */
  pump(): void {
    while (!this.closed && this.queue.length > 0 && this.queue[0].at <= this.clock.now) {
      const q = this.queue.shift()!;
      this.delivered++;
      this.deliver(q.raw);
    }
  }

  close(): void {
    this.closed = true;
    this.queue = [];
  }
}
