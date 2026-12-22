/**
 * Turns uneven frame times into whole simulation ticks. The simulation always steps by exactly `dt`; what is left over
 * is `alpha`, how far we are toward the next tick, so drawing can blend the last two states and motion stays smooth
 * on any display rate.
 */
export class FixedStep {
  private acc = 0;

  /** `maxFrame`: longest frame time counted, so a stalled tab does not replay minutes of ticks. */
  constructor(readonly dt: number, readonly maxFrame = 0.25) {}

  /** Adds a frame's seconds; returns how many ticks to run now. */
  advance(frameSec: number): number {
    const f = Number.isFinite(frameSec) ? Math.min(this.maxFrame, Math.max(0, frameSec)) : 0;
    this.acc += f;
    let n = 0;
    while (this.acc >= this.dt) {
      this.acc -= this.dt;
      n++;
    }
    return n;
  }

  /** 0..1, the share of the next tick already elapsed. */
  get alpha(): number {
    return this.acc / this.dt;
  }

  reset(): void {
    this.acc = 0;
  }
}
