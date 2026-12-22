/** One colour per player, in the order players sit in the round. Shared by the 3D beans and the lists on screen. */
export const BEAN_HEX = ['#ff5a5f', '#3da5ff', '#ffc233', '#4cd964', '#b06bff', '#ff8a3d', '#2fd4c8', '#ff6fb5'] as const;

/** The two sides of a team game: their colour, name and mark in a line of text. Team 0 shoots to the right. */
export const TEAM_HEX = ['#ff4f45', '#2f86ff'] as const;
export const TEAM_NAME = ['Đỏ', 'Xanh'] as const;
export const TEAM_DOT = ['🔴', '🔵'] as const;

export const beanHex = (index: number): string => BEAN_HEX[((index % BEAN_HEX.length) + BEAN_HEX.length) % BEAN_HEX.length];
