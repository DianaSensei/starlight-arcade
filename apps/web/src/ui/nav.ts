export type Dir = 'left' | 'right' | 'up' | 'down';
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The next thing to focus when moving in a direction: the nearest box whose centre lies that way, counting sideways
 * drift double so "down" prefers what is straight below. Returns the index in `boxes`, or -1.
 */
export function pickNext(boxes: readonly Box[], from: number, dir: Dir): number {
  const c = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const a = c(boxes[from]);
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const p = c(b);
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 1) return; // not in that direction
    const score = along + across * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [tabindex="0"]';

const visible = (e: HTMLElement): boolean => {
  const r = e.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  // Both are inherited, so the element itself knows what its parents say; one that takes the pointer again counts.
  const s = getComputedStyle(e);
  if (s.visibility === 'hidden' || s.pointerEvents === 'none') return false;
  return true;
};

/** The layer that owns the focus right now: a panel or menu on top, else the screen. None while a round is on. */
export function activeLayer(ui: HTMLElement): HTMLElement | null {
  const shown = (sel: string) => [...ui.querySelectorAll<HTMLElement>(sel)].find((e) => e.style.display !== 'none') ?? null;
  return shown('.pause') ?? shown('.sheet') ?? shown('.launcher') ?? shown('.lobby') ?? shown('.results');
}

/**
 * Moves the focus one step in a direction among the buttons and fields of a layer. A part of the screen marked `data-nav`
 * is asked first, with a `navmove` event: it may do something of its own with the key and cancel the move.
 */
export function moveFocus(layer: HTMLElement, dir: Dir): void {
  const own = layer.querySelector('[data-nav]');
  if (own && !own.dispatchEvent(new CustomEvent<Dir>('navmove', { detail: dir, cancelable: true }))) return;
  const items = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
  if (items.length === 0) return;
  const cur = items.indexOf(document.activeElement as HTMLElement);
  if (cur < 0) {
    items[0].focus();
    return;
  }
  const boxes = items.map((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const next = pickNext(boxes, cur, dir);
  if (next >= 0) items[next].focus();
}

const KEY_DIR: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/**
 * Arrow keys and a gamepad move the focus around the screen, and a gamepad's A and B press and go back, so everything can
 * be used without a mouse. `onBack` is called for Esc or B. Returns a function that stops it.
 */
export function installNav(ui: HTMLElement, onBack: () => void): () => void {
  const onKey = (e: KeyboardEvent) => {
    const dir = KEY_DIR[e.key];
    const layer = activeLayer(ui);
    if (!layer) return;
    if (e.key === 'Escape') return onBack();
    if (!dir) return;
    // In a text field the left and right keys belong to the text.
    if (e.target instanceof HTMLInputElement && (dir === 'left' || dir === 'right')) return;
    e.preventDefault();
    moveFocus(layer, dir);
  };
  document.addEventListener('keydown', onKey);

  // Gamepad: the d-pad or the left stick moves, A presses, B goes back. Polled each frame; a held direction repeats slowly.
  let raf = 0;
  const held = new Map<string, number>();
  const poll = () => {
    raf = requestAnimationFrame(poll);
    const pad = navigator.getGamepads?.().find((p) => p && p.connected);
    if (!pad) return;
    const now = performance.now();
    const pressed = (name: string, on: boolean, repeatMs: number): boolean => {
      if (!on) {
        held.delete(name);
        return false;
      }
      const last = held.get(name);
      if (last !== undefined && now - last < repeatMs) return false;
      held.set(name, last === undefined ? now + 250 : now); // the first repeat waits a little longer
      return true;
    };
    const layer = activeLayer(ui);
    if (!layer) return;
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const b = (i: number) => pad.buttons[i]?.pressed === true;
    if (pressed('left', b(14) || ax < -0.6, 180)) moveFocus(layer, 'left');
    if (pressed('right', b(15) || ax > 0.6, 180)) moveFocus(layer, 'right');
    if (pressed('up', b(12) || ay < -0.6, 180)) moveFocus(layer, 'up');
    if (pressed('down', b(13) || ay > 0.6, 180)) moveFocus(layer, 'down');
    if (pressed('a', b(0), 1e9)) (document.activeElement as HTMLElement | null)?.click();
    if (pressed('b', b(1), 1e9)) onBack();
  };
  raf = requestAnimationFrame(poll);
  return () => {
    document.removeEventListener('keydown', onKey);
    cancelAnimationFrame(raf);
  };
}
