import type { Playable, Screen } from '../playable';
import { HubScreen } from './hubScreen';
import { HudScreen } from './hudScreen';
import { PauseMenu } from './pauseMenu';
import { ResultsScreen } from './resultsScreen';
import { Toasts } from './toasts';

/** Shows the one screen that matches `game.screen`, and nothing else; drains notices into toasts. */
export class UiRoot {
  readonly toasts = new Toasts();
  private readonly hub: HubScreen;
  private readonly hud: HudScreen;
  private readonly results: ResultsScreen;
  private readonly pause: PauseMenu;
  private readonly screens: Record<Screen, HTMLElement>;
  private current: Playable | null = null;
  private shown: Screen | null = null;

  constructor(private readonly root: HTMLElement) {
    const game = () => this.current!;
    this.hub = new HubScreen(game, this.toasts);
    this.hud = new HudScreen(() => this.pause.toggle());
    this.results = new ResultsScreen(game);
    this.pause = new PauseMenu(
      () => game().leave(),
      () => (game().hub().mode === 'online' ? 'Rời phòng' : 'Về màn hình đầu'),
    );
    this.screens = { hub: this.hub.el, countdown: this.hud.el, playing: this.hud.el, results: this.results.el };
    this.root.append(this.hub.el, this.hud.el, this.results.el, this.pause.el, this.toasts.el);
    for (const el of new Set(Object.values(this.screens))) el.style.display = 'none';
  }

  set showStats(on: boolean) {
    this.hud.showStats = on;
  }

  get paused(): boolean {
    return this.pause.isOpen;
  }

  /** Esc: only while a round is on (the hub has its own leave button). */
  toggleMenu(): void {
    if (this.shown === 'countdown' || this.shown === 'playing') this.pause.toggle();
  }

  attach(game: Playable): void {
    this.current = game;
    this.shown = null;
  }

  update(fps: number): void {
    const g = this.current;
    if (!g) return;
    for (const n of g.takeNotices()) this.toasts.show(n);
    const s = g.screen;
    if (s !== this.shown) {
      for (const el of new Set(Object.values(this.screens))) el.style.display = 'none';
      this.screens[s].style.display = '';
      if (s === 'hub' || s === 'results') this.pause.toggle(false);
      this.shown = s;
    }
    if (s === 'hub') this.hub.render(g.hub());
    else if (s === 'results') this.results.render(g.results());
    else this.hud.render(g.hud(), fps);
  }
}
