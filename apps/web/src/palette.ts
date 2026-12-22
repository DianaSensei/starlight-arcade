import type { GameId } from '@starlight/party-sim';

/** One colour per player, in the order players sit in the round. Shared by the 3D beans and the lists on screen. */
export const BEAN_HEX = ['#ff5a5f', '#3da5ff', '#ffc233', '#4cd964', '#b06bff', '#ff8a3d', '#2fd4c8', '#ff6fb5'] as const;

/** The two sides of a team game: their colour and name. Team 0 shoots to the right. */
export const TEAM_HEX = ['#ff4f45', '#2f86ff'] as const;
export const TEAM_NAME = ['Đỏ', 'Xanh'] as const;

/** The floor of each game: three close shades in a repeating pattern, quiet enough for every bean colour to stand out on it. */
export const FLOOR_HEX: Record<GameId, readonly [string, string, string]> = {
  collapse: ['#86d3bf', '#a2e0cf', '#74c5b0'],
  stars: ['#b3c0ee', '#c5d0f5', '#a2b1e5'],
  bomb: ['#ecd0a4', '#f3debc', '#e0c08e'],
  soccer: ['#74cc6c', '#64bd5e', '#74cc6c'],
  sweep: ['#c9b5ea', '#d8c8f2', '#baa3e0'],
  paint: ['#e6e2d6', '#eeebe1', '#dcd7c9'],
};
export const ICE_HEX = ['#d3f0ff', '#e2f6ff', '#c3e8fb'] as const;
/** A tile about to fall, and a spring pad. */
export const WARN_HEX = '#ff7a4a';
export const PAD_HEX = '#ff9d2e';

export const beanHex = (index: number): string => BEAN_HEX[((index % BEAN_HEX.length) + BEAN_HEX.length) % BEAN_HEX.length];
