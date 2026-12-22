import type { PartyClient } from '@starlight/party-net';

/** The part of a WebSocket the link uses (so tests can pass a fake). */
export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}

export interface LinkOptions {
  open: (url: string) => SocketLike;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (h: unknown) => void;
}

const browserOptions = (): LinkOptions => ({
  open: (url) => new WebSocket(url) as unknown as SocketLike,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});

/** Keeps one WebSocket open for a PartyClient: reconnects with a growing pause (the client resumes its seat itself). */
export class SocketLink {
  private sock: SocketLike | null = null;
  private timer: unknown = null;
  private tries = 0;
  private stopped = false;

  constructor(
    private readonly url: string,
    private readonly client: PartyClient,
    private readonly opts: LinkOptions = browserOptions(),
  ) {}

  /** What PartyClient's `send` option should call. */
  readonly send = (raw: string): void => {
    if (this.sock) this.sock.send(raw);
  };

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.opts.clearTimer(this.timer);
    this.timer = null;
    const s = this.sock;
    this.sock = null;
    s?.close();
  }

  private connect(): void {
    const s = this.opts.open(this.url);
    this.sock = s;
    s.onopen = () => {
      if (this.sock !== s) return;
      this.tries = 0;
      this.client.onOpen();
    };
    s.onmessage = (e) => {
      if (this.sock === s && typeof e.data === 'string') this.client.receive(e.data);
    };
    s.onclose = () => {
      if (this.sock !== s) return;
      this.sock = null;
      this.client.onClose();
      if (this.stopped) return;
      const wait = Math.min(5000, 400 * 2 ** this.tries++);
      this.timer = this.opts.setTimer(() => {
        this.timer = null;
        if (!this.stopped) this.connect();
      }, wait);
    };
    s.onerror = () => {
      // A failed connect is followed by `close`, which does the work.
    };
  }
}
