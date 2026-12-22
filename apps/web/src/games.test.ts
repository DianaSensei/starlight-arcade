import { describe, expect, it } from 'vitest';
import { LocalGame } from './game';
import { GAMES, gameInfo } from './games';

const idle = () => ({ mx: 0, mz: 0, shove: false });

describe('game registry', () => {
  it('has a complete entry per game with unique ids', () => {
    expect(new Set(GAMES.map((g) => g.id)).size).toBe(GAMES.length);
    for (const g of GAMES) {
      expect(g.name).not.toBe('');
      expect(g.icon).not.toBe('');
      expect(gameInfo(g.id)).toBe(g);
    }
  });
});

describe('LocalGame with a hub', () => {
  it('starts in the hub, picks a game, plays, and comes back to the hub', () => {
    const game = new LocalGame(() => 5, 3, 'collapse', true);
    expect(game.screen).toBe('hub');
    expect(game.hub().canPick).toBe(true);
    game.pick('stars');
    expect(game.hub().selected).toBe('stars');
    game.ready();
    expect(['countdown', 'playing']).toContain(game.screen);
    let guard = 0;
    while (game.screen !== 'results' && guard++ < 60 * 200) game.update(1 / 60, idle);
    expect(game.screen).toBe('results');
    expect(game.results().canAgain).toBe(true);
    game.toHub();
    expect(game.screen).toBe('hub');
  });

  it('calls onLeave', () => {
    let left = 0;
    const game = new LocalGame(() => 1, 0, 'collapse', true, () => left++);
    game.leave();
    expect(left).toBe(1);
  });
});
