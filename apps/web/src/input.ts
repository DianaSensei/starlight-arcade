import type { Input } from '@starlight/party-sim';

/** Move keys to a move vector. The camera looks along +z, so W is +z (up the screen) and D is +x (right). */
export function moveFromKeys(down: ReadonlySet<string>): { mx: number; mz: number } {
  const has = (...codes: string[]) => codes.some((c) => down.has(c));
  const mx = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0);
  const mz = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0);
  const len = Math.hypot(mx, mz);
  return len > 1 ? { mx: mx / len, mz: mz / len } : { mx, mz };
}

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/** Keyboard state. A tap of Space is remembered until a tick uses it, so a quick press between two ticks is not lost. */
export class Keyboard {
  readonly down = new Set<string>();
  private shovePending = false;
  private dashPending = false;
  /** Called when R or Enter is pressed. */
  onRestart: () => void = () => {};
  /** Called when 1, 2 or 3 is pressed (index 0..2): choosing a game. */
  onDigit: (index: number) => void = () => {};
  /** Called when Esc is pressed. */
  onEscape: () => void = () => {};

  attach(target: Window): () => void {
    const kd = (e: KeyboardEvent) => {
      // A focused button or text field keeps its own keys (Space presses the button).
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement;
      if (GAME_KEYS.has(e.code) && !(typing && e.code === 'Space')) e.preventDefault();
      if (e.repeat) return;
      if (typing && e.code === 'Space') return;
      this.down.add(e.code);
      if (e.code === 'Space') this.shovePending = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dashPending = true;
      if (e.code === 'Escape') this.onEscape();
      // A focused button or text field handles Enter and digits itself.
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLButtonElement) return;
      if (e.code === 'KeyR' || e.code === 'Enter') this.onRestart();
      if (/^Digit[1-9]$/.test(e.code)) this.onDigit(Number(e.code.slice(5)) - 1);
    };
    const ku = (e: KeyboardEvent) => {
      this.down.delete(e.code);
    };
    const blur = () => {
      this.down.clear();
      this.shovePending = false;
      this.dashPending = false;
    };
    target.addEventListener('keydown', kd);
    target.addEventListener('keyup', ku);
    target.addEventListener('blur', blur);
    return () => {
      target.removeEventListener('keydown', kd);
      target.removeEventListener('keyup', ku);
      target.removeEventListener('blur', blur);
    };
  }

  /** What to give the simulation for the next tick. Uses up a remembered Space tap. */
  take(): Input {
    const { mx, mz } = moveFromKeys(this.down);
    const shove = this.shovePending || this.down.has('Space');
    this.shovePending = false;
    const dash = this.dashPending || this.down.has('ShiftLeft') || this.down.has('ShiftRight');
    this.dashPending = false;
    return { mx, mz, shove, dash };
  }
}
