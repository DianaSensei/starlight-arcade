import type { GameId } from '@starlight/party-sim';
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

/** The deck of cards is always there; these open over it. */
export type SheetId = 'friends' | 'settings' | 'profile' | 'join';
export type Route = { page: SheetId } | { page: 'deck' };

/** What every page can use. Pages never touch the network or storage directly. */
export interface LauncherCtx {
  store: LauncherStore;
  now(): number;
  /** The list of open rooms, or null when the server cannot be reached. */
  rooms(): Promise<PublicRoom[] | null>;
  choose(c: LaunchChoice): void;
  go(r: Route): void;
  /** Something about the profile or settings changed (the sidebar redraws). */
  changed(): void;
  /** The picture behind the launcher follows the game in focus. */
  backdrop(game: GameId | null): void;
  toast(text: string): void;
}
