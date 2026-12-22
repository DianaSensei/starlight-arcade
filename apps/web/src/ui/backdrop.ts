import type { GameId } from '@starlight/party-sim';
import { GAMES, gameInfo } from '../games';
import { h } from './dom';

let pointerHooked = false;
/** Puts the pointer position (-1..1) in --mx and --my on the page, so the CSS can tilt and shift things towards it. */
function hookPointer(): void {
  if (pointerHooked || typeof window === 'undefined') return;
  pointerHooked = true;
  let raf = 0;
  window.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const r = document.documentElement.style;
      r.setProperty('--mx', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      r.setProperty('--my', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    });
  });
}

/**
 * A full-screen picture behind a screen: the clip of the game in focus, blurred and darkened. One video per game stays in
 * place and they cross-fade, so changing the focus never reloads anything.
 */
export class Backdrop {
  readonly el = h('div', { cls: 'backdrop' });
  private readonly layers = new Map<GameId, { wrap: HTMLElement; video: HTMLVideoElement }>();
  private current: GameId | null = null;

  constructor() {
    hookPointer();
    for (const g of GAMES) {
      const video = h('video', { cls: 'backdrop__clip' });
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = `previews/${g.id}.webm`;
      video.addEventListener('error', () => video.remove());
      const wrap = h('div', { cls: 'backdrop__layer', style: { background: g.cover } }, video);
      this.layers.set(g.id, { wrap, video });
      this.el.append(wrap);
    }
    // Floating light motes and a slow aurora over the picture.
    this.el.append(h('div', { cls: 'backdrop__aurora' }));
    const motes = h('div', { cls: 'backdrop__motes' });
    for (let i = 0; i < 26; i++) {
      const size = 2 + ((i * 7) % 5);
      motes.append(h('i', { cls: 'mote', style: { left: `${(i * 37) % 100}%`, width: `${size}px`, height: `${size}px`, animationDuration: `${12 + ((i * 5) % 14)}s`, animationDelay: `-${(i * 3) % 20}s` } }));
    }
    this.el.append(motes, h('div', { cls: 'backdrop__shade' }));
  }

  /** Brings a game's picture forward (null: none). */
  show(id: GameId | null): void {
    if (id === this.current) return;
    this.current = id;
    for (const [gid, l] of this.layers) {
      const on = gid === id;
      l.wrap.classList.toggle('backdrop__layer--on', on);
      if (on) void Promise.resolve(l.video.play()).catch(() => {});
      else l.video.pause();
    }
    this.el.style.setProperty('--tint', id ? gameInfo(id).accent : '#28e7ff');
  }
}
