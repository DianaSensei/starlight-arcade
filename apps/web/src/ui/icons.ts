/** One set of solid icons for the whole game, drawn on a 24 by 24 grid. They take the colour of the text around them. */
const PATHS = {
  star: 'M12 1.8l3.1 6.6 7.2.9-5.3 4.9 1.4 7.1L12 17.8l-6.4 3.5 1.4-7.1L1.7 9.3l7.2-.9z',
  bomb: 'M14.6 6.3l1.9-1.9 3.1 3.1-1.9 1.9a8 8 0 1 1-3.1-3.1zM18.3 2.6l1.2 1.2 1.9-1.9-1.2-1.2zM21 4.9h2.5v1.7H21z',
  ball: 'M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm0 5.7l4.3 3.1-1.6 5.1H9.3l-1.6-5.1z',
  brick: 'M2 4h9v5H2zM13 4h9v5h-9zM2 11h4.5v5H2zM8.5 11h7v5h-7zM17.5 11H22v5h-4.5zM7 18.5h6V21H7z',
  spin: 'M12 2.5a9.5 9.5 0 1 0 9.5 9.5h-4.2A5.3 5.3 0 1 1 12 6.7zM15.5 1.5l7 3.2-6 4.6z',
  brush: 'M20.3 1.7l2 2L12.7 14.2l-2.9-2.9zM8.6 12.5l2.9 2.9c.3 4.3-3.5 6.6-9.5 6 2-1.8 1.3-3.9 2.4-6.2.8-1.7 2.3-2.7 4.2-2.7z',
  push: 'M2.5 9h8V3.5L22 12l-11.5 8.5V15h-8z',
  dash: 'M13.5 1.5L4 13.7h6.2L8.8 22.5 20 9.3h-6.7z',
  crown: 'M2 6.5l5 4 5-7 5 7 5-4L20 19H4z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 5h2.4v4.5l3.6 2.2-1.2 2-4.8-2.9z',
  check: 'M9.2 18.5L2.5 11.8l2.4-2.4 4.3 4.3L19.1 4l2.4 2.4z',
  cup: 'M6 2.5h12V5h4c0 5-2 7.5-5 7.5-.9 1.7-2 2.7-3.5 3v3H17v3H7v-3h3.5v-3C9 15.2 7.9 14.2 7 12.5 4 12.5 2 10 2 5h4zM4.3 7c.2 1.6.8 2.6 1.9 3.1L6 7zm15.4 0H18l-.2 3.1c1.1-.5 1.7-1.5 1.9-3.1z',
  fall: 'M9 2h6v9.5h5L12 22 4 11.5h5z',
  bot: 'M11 1.5h2V5h5.5A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5H11zM8.5 9a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm7 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM8 21h8v1.5H8z',
  eye: 'M12 4.5C6.5 4.5 2.7 8.7 1 12c1.7 3.3 5.5 7.5 11 7.5S21.3 15.3 23 12c-1.7-3.3-5.5-7.5-11-7.5zm0 3.3a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4z',
  away: 'M5 1.5h14v4.7L14.2 12l4.8 5.8v4.7H5v-4.7L9.8 12 5 6.2z',
  gear: 'M10 1.5h4l.6 3 2.2 1.2 2.9-1 2 3.5-2.3 2v2.6l2.3 2-2 3.5-2.9-1-2.2 1.2-.6 3h-4l-.6-3-2.2-1.2-2.9 1-2-3.5 2.3-2v-2.6l-2.3-2 2-3.5 2.9 1 2.2-1.2zM12 8.3a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z',
  friends: 'M8.5 3.5a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6zM0.8 20.5c0-4.3 3.2-7 7.7-7s7.7 2.7 7.7 7zM16.5 4.5a3.7 3.7 0 1 1-1.6 7c1.6-2 1.7-4.7.3-6.8zM18 20.5c0-2.8-.9-5-2.6-6.6 4.3-.5 7.8 2 7.8 6.6z',
  code: 'M3 5h18a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 21 19H3a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 3 5zm2 3v2.5h2.5V8zm4.5 0v2.5H12V8zM14 8v2.5h2.5V8zM5 13.5V16h9v-2.5zm11.5 0V16H19v-2.5z',
  history: 'M12.5 2.5A9.5 9.5 0 0 0 3.3 9.7L.8 9.2 4 15l5.2-4.1-3-.6A6.5 6.5 0 1 1 7.9 16.6l-2.1 2.1A9.5 9.5 0 1 0 12.5 2.5zM11.4 7h2.2v4.6l3.3 2-1.1 1.9-4.4-2.7z',
  lock: 'M12 1.5A5.5 5.5 0 0 0 6.5 7v2.5H5A1.5 1.5 0 0 0 3.5 11v10A1.5 1.5 0 0 0 5 22.5h14a1.5 1.5 0 0 0 1.5-1.5V11A1.5 1.5 0 0 0 19 9.5h-1.5V7A5.5 5.5 0 0 0 12 1.5zm0 2.8A2.7 2.7 0 0 1 14.7 7v2.5H9.3V7A2.7 2.7 0 0 1 12 4.3z',
  globe: 'M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zM4 11h3.5c.1-2 .5-3.9 1.2-5.3A8 8 0 0 0 4 11zm0 2a8 8 0 0 0 4.7 5.3C8 16.9 7.6 15 7.5 13zm6 0c.2 3.3 1.3 5.6 2 6 .7-.4 1.8-2.7 2-6zm4-2c-.2-3.3-1.3-5.6-2-6-.7.4-1.8 2.7-2 6zm2.5 2c-.1 2-.5 3.9-1.2 5.3A8 8 0 0 0 20 13zm3.5-2a8 8 0 0 0-4.7-5.3c.7 1.4 1.1 3.3 1.2 5.3z',
  play: 'M5 2.5l16 9.5L5 21.5z',
  wind: 'M2 8h11.5a2 2 0 1 0-2-2.5H8.7A4.8 4.8 0 1 1 13.5 10.8H2zM2 13h16a4.3 4.3 0 1 1-4.2 5.2h2.9A1.5 1.5 0 1 0 18 15.8H2zM2 18h8v2.8H2z',
  shield: 'M12 1.5l9 3v7c0 5.5-3.7 9.2-9 11-5.3-1.8-9-5.5-9-11v-7z',
  glove: 'M8.5 2.5h7A5.5 5.5 0 0 1 21 8v4.5a5 5 0 0 1-3 4.6v4.4H7.5v-4.3A5 5 0 0 1 4.9 15L2.6 11.2a2.3 2.3 0 0 1 3.4-3V8a5.5 5.5 0 0 1 2.5-5.5z',
  quake: 'M13 1.5l9.5 20h-21l6-12.7 2.2 3.2 2-4.5 2.2 5.5 1.5-3z',
  back: 'M10.5 3.5v5.2c7 .3 11 4.3 11.5 11.8-2.6-4-6.3-5.8-11.5-5.8v5.3L1.5 11.7z',
  link: 'M10.2 13.8a4.7 4.7 0 0 1 0-6.6l3.5-3.5a4.7 4.7 0 0 1 6.6 6.6l-2 2-2-2 2-2a1.9 1.9 0 0 0-2.6-2.6l-3.5 3.5a1.9 1.9 0 0 0 0 2.6zm3.6-3.6a4.7 4.7 0 0 1 0 6.6l-3.5 3.5a4.7 4.7 0 0 1-6.6-6.6l2-2 2 2-2 2a1.9 1.9 0 0 0 2.6 2.6l3.5-3.5a1.9 1.9 0 0 0 0-2.6z',
  menu: 'M3 4.5h18v3.2H3zM3 10.4h18v3.2H3zM3 16.3h18v3.2H3z',
  close: 'M5 2.7L12 9.7l7-7L21.3 5l-7 7 7 7-2.3 2.3-7-7-7 7L2.7 19l7-7-7-7z',
  plus: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',
} as const;

export type IconName = keyof typeof PATHS;

const NS = 'http://www.w3.org/2000/svg';

/** An icon the size of the text it stands in. `label` makes it mean something to a screen reader (and a tooltip). */
export function icon(name: IconName, label = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ic');
  svg.dataset.icon = name;
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    const t = document.createElementNS(NS, 'title');
    t.textContent = label;
    svg.append(t);
  } else svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  p.setAttribute('fill-rule', 'evenodd');
  svg.append(p);
  return svg;
}

/** The same drawing on a canvas (for a sign in the 3D world), `size` px wide with its top left corner at (x, y). */
export function drawIcon(g: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number): void {
  g.save();
  g.translate(x, y);
  g.scale(size / 24, size / 24);
  g.fill(new Path2D(PATHS[name]), 'evenodd');
  g.restore();
}
