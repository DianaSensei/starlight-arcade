import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { drawIcon, type IconName } from '../ui/icons';
import { matte } from './shapes';

/** The font of the page, for words painted into the 3D world. */
const FONT = '"Baloo 2 Variable", system-ui, sans-serif';
const INK = '#232a55';

/** A flat board (that always faces the camera, unless `fixed`), painted with `draw` (again once the font has loaded). */
function board(name: string, scene: Scene, width: number, px: [number, number], draw: (g: CanvasRenderingContext2D) => void, fixed = false): Mesh {
  const tex = new DynamicTexture(`${name}Tex`, { width: px[0], height: px[1] }, scene, true);
  tex.hasAlpha = true;
  const g = tex.getContext() as unknown as CanvasRenderingContext2D;
  const paint = () => {
    g.clearRect(0, 0, px[0], px[1]);
    draw(g);
    tex.update();
  };
  paint();
  const m = CreatePlane(name, { width, height: (width * px[1]) / px[0] }, scene);
  if (!fixed) m.billboardMode = Mesh.BILLBOARDMODE_ALL;
  m.isPickable = false;
  const mat = matte(scene, `${name}Mat`, '#ffffff', 1);
  mat.disableLighting = true;
  mat.diffuseTexture = tex;
  mat.useAlphaFromDiffuseTexture = true;
  m.material = mat;
  void document.fonts?.load(`800 40px ${FONT}`).then(() => !m.isDisposed() && paint());
  return m;
}

/** A pill with a shade below it, `w` wide in the middle of the canvas. */
function pill(g: CanvasRenderingContext2D, cx: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = 'rgba(35,42,85,0.25)';
  g.beginPath();
  g.roundRect(cx - w / 2, y + h * 0.1, w, h, h / 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(cx - w / 2, y, w, h, h / 2);
  g.fill();
}

/** A name over somebody's head, like the name plates of a round. */
export function createNameTag(scene: Scene, text: string, mine: boolean): Mesh {
  return board('nameTag', scene, 5, [320, 80], (g) => {
    g.font = `700 40px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    pill(g, 160, 10, Math.min(312, g.measureText(text).width + 44), 52, mine ? '#ffc42e' : '#fffaf0');
    g.fillStyle = INK;
    g.fillText(text, 160, 39, 290);
  });
}

/** The sign of a game: its icon in a disc of its colour, and its name. */
export function createGameSign(scene: Scene, name: string, icon: IconName, color: string): Mesh {
  return board('gameSign', scene, 7.4, [592, 144], (g) => {
    g.font = `800 66px ${FONT}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const w = g.measureText(name).width + 164;
    const left = 296 - w / 2;
    pill(g, 296, 14, w, 104, '#fffaf0');
    g.fillStyle = color;
    g.beginPath();
    g.arc(left + 56, 66, 42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    drawIcon(g, icon, left + 31, 41, 50);
    g.fillStyle = INK;
    g.fillText(name, left + 116, 71);
  });
}

/** The place on the front of a step of the podium. */
export function createPlaceNumber(scene: Scene, text: string): Mesh {
  return board('placeNumber', scene, 2, [256, 160], (g) => {
    g.font = `800 ${text.length > 1 ? 92 : 140}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(35,42,85,0.62)';
    g.fillText(text, 128, 90);
  }, true);
}
