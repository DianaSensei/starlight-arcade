import type { GameId } from '@starlight/party-sim';
import type { History } from '../../history';
import type { LauncherStore } from '../../store';

/** A room anyone can join, as the server lists it. */
export interface PublicRoom {
  code: string;
  game: GameId;
  players: number;
  max: number;
  /** In the lobby, or a round is running (new people watch until the next one). */
  inRound: boolean;
  host: string;
}

/** What the launcher decided. `main` turns it into a game. */
export type LaunchChoice = { kind: 'solo'; game: GameId } | { kind: 'create'; game: GameId; isPublic: boolean } | { kind: 'join'; code: string };

/** The home screen is always there; these open over it. */
export type SheetId = 'friends' | 'settings' | 'profile' | 'join';
export type Route = { page: SheetId } | { page: 'home' };

/** What every page can use. Pages never touch the network or storage directly. */
export interface LauncherCtx {
  store: LauncherStore;
  history: History;
  now(): number;
  /** The list of open rooms, or null when the server cannot be reached. */
  rooms(): Promise<PublicRoom[] | null>;
  choose(c: LaunchChoice): void;
  go(r: Route): void;
  /** Something about the profile or settings changed (the top bar redraws). */
  changed(): void;
  /** The 3D scene behind the launcher follows the game in focus. */
  focus(game: GameId): void;
  toast(text: string): void;
}
