import type { GameId } from '../types';
import { bomb } from './bomb';
import { collapse } from './collapse';
import { paint } from './paint';
import { soccer } from './soccer';
import { stars } from './stars';
import { sweep } from './sweep';
import type { GameRules } from './types';

/** The rules of every game. A new game is one file here, plus its entry in GAME_IDS. */
export const RULES: Readonly<Record<GameId, GameRules>> = { collapse, stars, bomb, soccer, sweep, paint };

/** The clock a game is played to, ticks, or null when it has none. */
export const clockTicks = (game: GameId): number | null => RULES[game].clock ?? null;
