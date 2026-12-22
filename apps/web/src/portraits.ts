import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { BEAN_HEX, TEAM_HEX } from './palette';
import { addBand, createBeanKit, poseArms } from './scene/bean';
import { ANY_HEX, faceVar } from './ui/face';

const SIZE = 160;

/**
 * Takes a picture of the 3D bean in every colour (and in both teams' colours) and hands them to the page as CSS variables,
 * so every list shows the very beans that run about in the arena. Done once, a picture at a time between frames.
 */
export async function takePortraits(engine: AbstractEngine): Promise<void> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 0);
  const cam = new ArcRotateCamera('portrait', Math.PI / 2 + 0.2, 1.36, 3.05, new Vector3(0, 0.88, 0), scene);
  cam.fov = 0.36;
  cam.minZ = 0.1;
  const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.72;
  hemi.groundColor = new Color3(0.6, 0.62, 0.75);
  const sun = new DirectionalLight('s', new Vector3(0.5, -0.8, -0.7).normalize(), scene);
  sun.intensity = 0.5;
  const bean = createBeanKit(scene).make('#ffffff');
  poseArms(bean, 'rest', 0);
  const band = addBand(scene, bean, Color3.White());
  const bandMat = band.material as StandardMaterial;
  band.setEnabled(false);
  const rtt = new RenderTargetTexture('portraitRt', SIZE, scene, { generateMipMaps: false });
  rtt.samples = 4;
  rtt.activeCamera = cam;
  // Named one by one: this scene never draws a frame of its own, so it has no list of what is in view.
  rtt.renderList = bean.root.getChildMeshes();
  rtt.clearColor = new Color4(0, 0, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  try {
    await scene.whenReadyAsync();
    const shoot = async (name: string): Promise<void> => {
      rtt.render();
      const raw = (await rtt.readPixels()) as Uint8Array | null;
      if (!raw || !g) return;
      const img = g.createImageData(SIZE, SIZE);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const from = ((SIZE - 1 - y) * SIZE + x) * 4;
          const to = (y * SIZE + x) * 4;
          const a = raw[from + 3];
          // Along the outline the colour is already mixed with nothing: take that out again, or it gets a dark rim.
          for (let c = 0; c < 3; c++) img.data[to + c] = a > 0 ? Math.min(255, (raw[from + c] * 255) / a) : 0;
          img.data[to + 3] = a;
        }
      }
      g.putImageData(img, 0, 0);
      document.documentElement.style.setProperty(name, `url(${canvas.toDataURL('image/png')})`);
    };
    for (const [k, hex] of BEAN_HEX.entries()) {
      bean.setColor(Color3.FromHexString(hex));
      await shoot(faceVar(k));
    }
    bean.setColor(Color3.FromHexString(ANY_HEX));
    await shoot(faceVar(-1));
    band.setEnabled(true);
    for (const [t, team] of TEAM_HEX.entries()) {
      bean.setColor(Color3.FromHexString(team));
      for (const [k, hex] of BEAN_HEX.entries()) {
        bandMat.diffuseColor.copyFrom(Color3.FromHexString(hex));
        bandMat.emissiveColor.copyFrom(bandMat.diffuseColor).scaleInPlace(0.2);
        await shoot(faceVar(k, t));
      }
    }
  } finally {
    rtt.dispose();
    scene.dispose();
  }
}
