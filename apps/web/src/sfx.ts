/**
 * Interface sounds made on the spot with the Web Audio API (no sound files): a tick when the focus moves, a bright blip
 * for a press, a rising whoosh, a chime. Silent until the page has had a click or key (browsers refuse earlier).
 */
export class Sfx {
  enabled = true;
  private ctx: AudioContext | null = null;
  private lastTick = 0;
  private lastPaint = 0;

  private audio(): AudioContext | null {
    if (!this.enabled || typeof AudioContext === 'undefined') return null;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx.state === 'running' ? this.ctx : null;
  }

  private tone(freq: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0): void {
    const c = this.audio();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** The focus moved. */
  tick(): void {
    const now = performance.now();
    if (now - this.lastTick < 45) return;
    this.lastTick = now;
    this.tone(880, 1320, 0.06, 0.05, 'triangle');
  }

  /** A button was pressed. */
  ok(): void {
    this.tone(520, 1040, 0.12, 0.09, 'square');
    this.tone(1040, 1560, 0.16, 0.06, 'triangle', 0.07);
  }

  /** Something big comes in. */
  whoosh(): void {
    this.tone(120, 1800, 0.55, 0.07, 'sawtooth');
  }

  /** A shove: a short thump (quieter when it is someone else's). */
  shove(mine: boolean): void {
    this.tone(180, 60, 0.12, mine ? 0.12 : 0.05, 'triangle');
  }

  /** A dash: a quick rising rush. */
  dash(mine: boolean): void {
    this.tone(300, 1200, 0.16, mine ? 0.07 : 0.03, 'sawtooth');
  }

  /** A power-up or a star picked up. */
  pickup(mine: boolean): void {
    if (!mine) return;
    this.tone(660, 990, 0.1, 0.08, 'square');
    this.tone(990, 1480, 0.14, 0.06, 'triangle', 0.07);
  }

  /** This player just painted a tile: a soft plop, a little higher the more tiles they have. */
  paint(count: number): void {
    const now = performance.now();
    if (now - this.lastPaint < 90) return;
    this.lastPaint = now;
    const f = 330 + Math.min(30, count) * 14;
    this.tone(f, f * 1.35, 0.07, 0.045, 'sine');
  }

  /** The bomb's tick: higher and louder when it is on this player. */
  bombTick(mine: boolean): void {
    this.tone(mine ? 1250 : 820, mine ? 1100 : 760, 0.05, mine ? 0.09 : 0.035, 'square');
  }

  /** The bomb changed hands: an alarm for whoever got it, a low blip for the others. */
  bombPass(mine: boolean): void {
    if (mine) [0, 0.1].forEach((d) => this.tone(880, 660, 0.09, 0.1, 'square', d));
    else this.tone(420, 620, 0.08, 0.05, 'triangle');
  }

  /** It went off. */
  boom(): void {
    this.tone(160, 28, 0.7, 0.24, 'sawtooth');
    this.tone(90, 30, 0.9, 0.22, 'triangle', 0.02);
    this.tone(900, 80, 0.18, 0.08, 'square');
  }

  /** A football kicked: a dull thud with a snap on top. */
  kick(mine: boolean): void {
    this.tone(210, 70, 0.14, mine ? 0.16 : 0.08, 'sine');
    this.tone(900, 300, 0.05, mine ? 0.06 : 0.03, 'square');
  }

  /** A goal: a fanfare, or a falling pair of notes when it is against this player's team. */
  goal(ours: boolean): void {
    if (ours) [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f * 1.01, 0.22, 0.09, 'square', i * 0.07));
    else [440, 330].forEach((f, i) => this.tone(f, f * 0.94, 0.3, 0.08, 'triangle', i * 0.18));
  }

  /** The referee's whistle at a kick-off. */
  whistle(): void {
    this.tone(2300, 2360, 0.09, 0.05, 'square');
    this.tone(2360, 2280, 0.24, 0.05, 'square', 0.12);
  }

  /** Someone fell out of the round. */
  fall(mine: boolean): void {
    this.tone(520, 90, mine ? 0.7 : 0.4, mine ? 0.1 : 0.05, 'sine');
  }

  /** A mid-round event starts (kind as EVENT_* in party-sim): a low rumble for the quake, a swell for the wind, a bright run for gold and the big brush. */
  eventStart(kind: number): void {
    if (kind === 3) this.tone(70, 40, 0.9, 0.12, 'sawtooth');
    else if (kind === 2 || kind === 4) [784, 988, 1319].forEach((f, i) => this.tone(f, f, 0.25, 0.07, 'sine', i * 0.08));
    else this.tone(200, 500, 0.8, 0.05, 'sawtooth');
  }

  /** The podium: a fanfare for the winner, two calm notes for everybody else. */
  results(won: boolean): void {
    if (won) [523, 523, 523, 698, 880, 1047].forEach((f, i) => this.tone(f, f * 1.01, i > 2 ? 0.34 : 0.12, 0.09, 'square', [0, 0.12, 0.24, 0.36, 0.52, 0.68][i]));
    else [523, 659].forEach((f, i) => this.tone(f, f, 0.4, 0.07, 'triangle', i * 0.16));
  }

  /** The logo lands. */
  chime(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.5, 0.07, 'sine', i * 0.09));
  }
}
