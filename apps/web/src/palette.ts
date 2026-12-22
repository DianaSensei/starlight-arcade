/** One colour per player, in the order players sit in the round. Shared by the 3D beans and the lists on screen. */
export const BEAN_HEX = ['#ff5a5f', '#3da5ff', '#ffc233', '#4cd964', '#b06bff', '#ff8a3d', '#2fd4c8', '#ff6fb5'] as const;

export const beanHex = (index: number): string => BEAN_HEX[((index % BEAN_HEX.length) + BEAN_HEX.length) % BEAN_HEX.length];
