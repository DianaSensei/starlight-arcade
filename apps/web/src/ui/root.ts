import type { Playable, Screen } from '../playable';
import { HubScreen } from './hubScreen';
import { HudScreen } from './hudScreen';
import { PauseMenu } from './pauseMenu';
import { ResultsScreen } from './resultsScreen';
import type { PartyScene } from '../partyScene';
import type { Projector } from '../scene/project';
import { Toasts } from './toasts';

const LINGER_MS = 1500;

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

  /** The 3D scene of the room and the podium, for the names over the people. */
  party: Pick<PartyScene, 'spots' | 'project'> | null = null;
  /** When the round on show was over, ms, or null while it is not. */
  private overAt: number | null = null;

  /** `lingerMs`: how long the arena stays after the end of a round, so everybody sees how it ended. */
  constructor(private readonly root: HTMLElement, private readonly lingerMs = LINGER_MS) {
    const game = () => this.current!;
    this.hub = new HubScreen(game, this.toasts);
    this.hud = new HudScreen(() => this.pause.toggle());
    this.results = new ResultsScreen(game);
    this.pause = new PauseMenu(
      () => game().leave(),
      () => (game().hub().mode === 'online' ? 'Rời phòng' : 'Về màn hình chính'),
    );
    this.screens = { hub: this.hub.el, countdown: this.hud.el, playing: this.hud.el, results: this.results.el };
    this.root.append(this.hub.el, this.hud.el, this.results.el, this.pause.el, this.toasts.el);
    for (const el of new Set(Object.values(this.screens))) el.style.display = 'none';
  }

  set showStats(on: boolean) {
    this.hud.showStats = on;
  }

  /** Where a point of the arena is on the page, for the names over the beans. */
  set project(p: Projector) {
    this.hud.project = p;
  }

  /** The screen on show, which is the game's own except for the moment after a round ends. */
  get screen(): Screen | null {
    return this.shown;
  }

  /** A line of its own for the results on show. */
  set resultNote(text: string) {
    this.results.extra = text;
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
    const s = this.choose(g);
    if (s !== this.shown) {
      for (const el of new Set(Object.values(this.screens))) el.style.display = 'none';
      this.screens[s].style.display = '';
      if (s === 'hub' || s === 'results') this.pause.toggle(false);
      this.toasts.el.classList.toggle('toasts--low', s === 'countdown' || s === 'playing');
      this.toasts.el.classList.toggle('toasts--room', s === 'hub');
      this.toasts.el.classList.toggle('toasts--podium', s === 'results');
      this.shown = s;
    }
    if (s === 'hub') {
      const state = g.hub();
      this.hub.render(state);
      if (this.party) this.hub.place(state, this.party.spots, this.party.project);
    } else if (s === 'results') {
      this.results.render(g.results());
      if (this.party) this.results.place(this.party.spots, this.party.project);
    } else {
      const state = g.hud();
      this.hud.render(this.overAt === null ? state : { ...state, banner: g.results().title }, fps, g);
    }
  }

  private choose(g: Playable): Screen {
    const live = this.shown === 'playing' || this.shown === 'countdown';
    if (g.screen !== 'results' || !live) {
      this.overAt = null;
      return g.screen;
    }
    const now = performance.now();
    this.overAt ??= now;
    if (now - this.overAt < this.lingerMs) return 'playing';
    this.overAt = null;
    return 'results';
  }
}
