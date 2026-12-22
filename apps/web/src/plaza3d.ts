import '@babylonjs/core/Materials/standardMaterial.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import '@babylonjs/core/Meshes/instancedMesh.js';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import type { GameId } from '@starlight/party-sim';
import { gameProps, type DioramaTick } from './diorama';
import { GAMES } from './games';
import { BEAN_HEX } from './palette';
import type { Stage } from './stage3d';

const ISLAND_R = 17;
const PORTAL_R = 12.4;
const NEAR = 5.2;
const ENTER = 1.7;
const WALK = 9;

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export interface Plaza extends Stage {
  /** The bean stands near a portal (its game gets the focus). */
  onNear: (game: GameId) => void;
  /** The bean walked into a portal. */
  onEnter: (game: GameId) => void;
  /** How many open rooms each game has: one glowing orb each, circling over its portal. */
  setRooms(counts: Partial<Record<GameId, number>>): void;
}

interface Portal {
  id: GameId;
  pos: Vector3;
  front: Vector3;
  ring: Mesh;
  swirl: Mesh;
  glow: PointLight;
  tint: Color3;
  lit: number;
  mini: TransformNode;
  minis: Mini;
  orbs: Mesh[];
  rooms: number;
}

interface Mini {
  runners: { node: TransformNode; r: number; sp: number; ph: number }[];
  spinners: Mesh[];
  bar: Mesh | null;
  props: DioramaTick | null;
  tiles: { mesh: Mesh; mat: StandardMaterial; base: Color3; seed: number }[];
}

/**
 * A little floating island for the home screen: glowing portals, one per game, and a bean you walk between them
 * (WASD, or the arrow keys on the menu make it walk to the portal of the game in focus). Walk into a portal to start.
 */
export interface PlazaOptions {
  /** The player's bean colour (index) and name. */
  color: number;
  name: string;
  /** Names of people played with before: they stroll about the island. */
  others: readonly string[];
}

export function createPlaza(engine: AbstractEngine, opts: PlazaOptions): Plaza {
  const scene = new Scene(engine);
  const WARN = new Color3(1, 0.42, 0.22);
  scene.clearColor = new Color4(0.03, 0.02, 0.1, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.011;
  scene.fogColor = new Color3(0.03, 0.02, 0.1);
  const bloom = new GlowLayer('glow', scene, { blurKernelSize: 48 });
  bloom.intensity = 0.45;
  const cam = new ArcRotateCamera('plazaCam', -Math.PI / 2, 0.86, 31, Vector3.Zero(), scene);
  cam.fov = 0.8;
  cam.minZ = 1;
  cam.maxZ = 400;
  cam.targetScreenOffset = new Vector2(-0.16, -0.06);
  const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.38;
  hemi.diffuse = new Color3(0.75, 0.8, 1);
  hemi.groundColor = new Color3(0.25, 0.12, 0.4);
  const key = new PointLight('key', new Vector3(-8, 22, -16), scene);
  key.intensity = 0.25;

  const mat = (name: string, diffuse: Color3, emissive = 0.1): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = diffuse;
    m.emissiveColor = diffuse.scale(emissive);
    m.specularColor = Color3.Black();
    return m;
  };

  const buildMini = (game: GameId, parent: TransformNode, tint: Color3): Mini => {
    const out: Mini = { runners: [], spinners: [], bar: null, props: null, tiles: [] };
    const N = 5;
    const C = 0.62;
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        const m = CreateBox(`mt${a}${b}`, { width: C - 0.04, depth: C - 0.04, height: 0.4 }, scene);
        m.parent = parent;
        m.position.set((a - 2) * C, -0.2, (b - 2) * C);
        const base = Color3.FromHexString(['#7fd6c2', '#5fbfae', '#98e0cf'][(a + 2 * b) % 3]);
        const mm = mat(`mm${a}${b}`, base.clone(), 0.2);
        m.material = mm;
        out.tiles.push({ mesh: m, mat: mm, base, seed: a * 13 + b * 29 + 3 });
      }
    }
    const hue = [0, 1, 2].map((q) => Color3.FromHexString(BEAN_HEX[(q * 3 + 1) % BEAN_HEX.length]));
    hue.forEach((c, q) => {
      const n = new TransformNode(`mb${q}`, scene);
      n.parent = parent;
      const body = CreateCapsule(`mbb${q}`, { height: 0.8, radius: 0.3, tessellation: 10, subdivisions: 1 }, scene);
      body.parent = n;
      body.position.y = 0.4;
      body.material = mat(`mbm${q}`, c, 0.3);
      out.runners.push({ node: n, r: 0.5 + q * 0.45, sp: (q % 2 ? 1 : -1) * (1.1 + q * 0.25), ph: q * 2.1 });
    });
    if (game === 'stars') {
      const gold = mat('mgold', new Color3(1, 0.82, 0.2), 0.8);
      for (let q = 0; q < 4; q++) {
        const st = CreatePolyhedron(`ms${q}`, { type: 1, size: 0.22 }, scene);
        st.parent = parent;
        st.position.set(Math.cos(q * 1.6) * 1.1, 0.55, Math.sin(q * 1.6) * 1.1);
        st.material = gold;
        out.spinners.push(st);
      }
    }
    if (game === 'sweep') {
      const bm = mat('mbar', new Color3(0.95, 0.4, 0.25), 0.6);
      out.bar = CreateBox('mbarb', { width: 2.9, height: 0.2, depth: 0.2 }, scene);
      out.bar.parent = parent;
      out.bar.position.y = 0.35;
      out.bar.material = bm;
    }
    void tint;
    out.props = gameProps(scene, game, { parent, cell: C, runners: out.runners, colors: hue, tiles: out.tiles });
    return out;
  };

  // The island: rings of tiles, the outer ones a little lower.
  const tileMats = ['#7fd6c2', '#5fbfae', '#98e0cf'].map((c, i) => mat(`tm${i}`, Color3.FromHexString(c)));
  let k = 0;
  for (let ix = -ISLAND_R; ix <= ISLAND_R; ix += 2) {
    for (let iz = -ISLAND_R; iz <= ISLAND_R; iz += 2) {
      const d = Math.hypot(ix, iz);
      if (d > ISLAND_R) continue;
      const t = CreateBox(`t${k}`, { width: 1.92, depth: 1.92, height: 1.4 }, scene);
      t.position.set(ix, -0.7 - (d > ISLAND_R - 4 ? hash(k) * 0.35 : 0), iz);
      t.material = tileMats[(ix / 2 + 2 * (iz / 2) + 400) % 3];
      bloom.addExcludedMesh(t);
      k++;
    }
  }
  const under = CreateCylinder('under', { diameterTop: ISLAND_R * 2, diameterBottom: 4, height: 9, tessellation: 40 }, scene);
  under.position.y = -6;
  under.material = mat('underm', new Color3(0.18, 0.1, 0.32), 0.25);

  // Portals.
  const emojiTex = (icon: string): DynamicTexture => {
    const [emoji, name] = icon.split('|');
    const t = new DynamicTexture('ic', { width: 512, height: 256 }, scene, true);
    t.hasAlpha = true;
    const g = t.getContext() as unknown as CanvasRenderingContext2D;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '110px sans-serif';
    g.fillText(emoji, 256, 80);
    g.font = 'italic 900 62px Arial Black, Impact, sans-serif';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(7,6,26,0.9)';
    g.strokeText(name.toUpperCase(), 256, 188);
    g.fillStyle = '#ffffff';
    g.fillText(name.toUpperCase(), 256, 188);
    t.update();
    return t;
  };
  const portals: Portal[] = GAMES.map((def, i) => {
    const a = (i - (GAMES.length - 1) / 2) * 0.62;
    const tint = Color3.FromHexString(def.accent);
    const pos = new Vector3(Math.sin(a) * PORTAL_R, 0, Math.cos(a) * PORTAL_R);
    const node = new TransformNode(`portal${i}`, scene);
    node.position.copyFrom(pos);
    node.rotation.y = a + Math.PI;
    const ring = CreateTorus(`ring${i}`, { diameter: 6.4, thickness: 0.7, tessellation: 40 }, scene);
    ring.parent = node;
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 3.6;
    const rm = mat(`rm${i}`, tint.scale(0.5), 1.4);
    ring.material = rm;
    const swirl = CreateDisc(`swirl${i}`, { radius: 2.9, tessellation: 32 }, scene);
    swirl.parent = node;
    swirl.position.y = 3.6;
    const sm = mat(`sm${i}`, tint.scale(0.35), 1.7);
    sm.alpha = 0.55;
    sm.backFaceCulling = false;
    swirl.material = sm;
    const base = CreateCylinder(`base${i}`, { diameter: 5.6, height: 0.5, tessellation: 32 }, scene);
    base.parent = node;
    base.position.y = 0.25;
    base.material = mat(`bs${i}`, tint.scale(0.45), 0.9);
    // A miniature of the game's arena floats in the ring: it grows and turns faster when the portal is the one in focus.
    const mini = new TransformNode(`mini${i}`, scene);
    mini.parent = node;
    mini.position.y = 3.6;
    const minis = buildMini(def.id, mini, tint);
    const label = CreatePlane(`lab${i}`, { width: 5.6, height: 2.8 }, scene);
    label.parent = node;
    label.position.y = 8.2;
    label.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const lm = new StandardMaterial(`lm${i}`, scene);
    lm.diffuseTexture = emojiTex(`${def.icon}|${def.name}`);
    lm.emissiveColor = Color3.White();
    lm.useAlphaFromDiffuseTexture = true;
    lm.disableLighting = true;
    label.material = lm;
    bloom.addExcludedMesh(label);
    const glow = new PointLight(`pg${i}`, new Vector3(pos.x, 4, pos.z - 1.5), scene);
    glow.diffuse = tint;
    glow.intensity = 0.4;
    glow.range = 13;
    const front = new Vector3(Math.sin(a) * (PORTAL_R - 3.4), 0, Math.cos(a) * (PORTAL_R - 3.4));
    // One orb per open room, circling over the ring.
    const orbM = mat(`orb${i}`, tint, 1.8);
    const orbs = Array.from({ length: 6 }, (_, q) => {
      const o = CreateSphere(`or${i}${q}`, { diameter: 0.75, segments: 8 }, scene);
      o.parent = node;
      o.material = orbM;
      o.isVisible = false;
      return o;
    });
    return { id: def.id, pos, front, ring, swirl, glow, tint, lit: 0, mini, minis, orbs, rooms: 0 };
  });

  // Glowing paths from the middle to each portal, lanterns along the edge, a few trees, a fountain.
  for (const p of portals) {
    const len = Math.hypot(p.front.x, p.front.z - 3.5);
    const path = CreateBox('path', { width: 1.1, height: 0.06, depth: len }, scene);
    path.position.set(p.front.x / 2, 0.04, 3.5 + (p.front.z - 3.5) / 2);
    path.rotation.y = Math.atan2(p.front.x, p.front.z - 3.5);
    path.material = mat('pathm', p.tint.scale(0.5), 1.6);
    bloom.addExcludedMesh(path);
  }
  const lampM = mat('lamp', new Color3(1, 0.85, 0.5), 1.2);
  const poleM = mat('pole', new Color3(0.25, 0.2, 0.4), 0.2);
  for (let q = 0; q < 12; q++) {
    const a = (q / 12) * Math.PI * 2;
    const x = Math.cos(a) * (ISLAND_R - 1.2);
    const z = Math.sin(a) * (ISLAND_R - 1.2);
    const pole = CreateCylinder(`pole${q}`, { diameter: 0.25, height: 3, tessellation: 6 }, scene);
    pole.position.set(x, 1.5, z);
    pole.material = poleM;
    const lamp = CreateSphere(`lamp${q}`, { diameter: 0.9, segments: 6 }, scene);
    lamp.position.set(x, 3.2, z);
    lamp.material = lampM;
  }
  const leafM = mat('leaf', new Color3(0.2, 0.7, 0.5), 0.35);
  const trunkM = mat('trunk', new Color3(0.45, 0.3, 0.25), 0.15);
  [[-14, 6], [14, 6], [-12, 11], [12, 11], [-6, 15], [6, 15]].forEach(([x, z], q) => {
    const trunk = CreateCylinder(`trunk${q}`, { diameter: 0.7, height: 2.6, tessellation: 7 }, scene);
    trunk.position.set(x, 1.3, z);
    trunk.material = trunkM;
    const top = CreateSphere(`top${q}`, { diameter: 3 + hash(q), segments: 8 }, scene);
    top.position.set(x, 3.8, z);
    top.material = leafM;
  });
  const fountain = CreateCylinder('fountain', { diameter: 3.2, height: 0.6, tessellation: 24 }, scene);
  fountain.position.set(0, 0.3, 3.5);
  fountain.material = mat('fm', new Color3(0.3, 0.25, 0.5), 0.3);
  const water = CreateSphere('water', { diameter: 1.4, segments: 10 }, scene);
  water.position.set(0, 1.1, 3.5);
  water.scaling.y = 1.6;
  water.material = mat('wm', new Color3(0.3, 0.8, 1), 1.4);

  // Far away: floating crystals and a ring of tiny lights, for depth.
  const crystalM = mat('cr', new Color3(0.6, 0.5, 1), 0.9);
  const crystals: Mesh[] = [];
  for (let c = 0; c < 18; c++) {
    const m = CreatePolyhedron(`c${c}`, { type: 1, size: 0.6 + hash(c) * 1.2 }, scene);
    const a = hash(c + 3) * Math.PI * 2;
    const r = 24 + hash(c + 9) * 26;
    m.position.set(Math.cos(a) * r, -4 + hash(c + 5) * 16, Math.sin(a) * r);
    m.material = crystalM;
    crystals.push(m);
  }

  // The bean.
  const tag = (text: string, parent: TransformNode, hot: boolean): void => {
    const t = new DynamicTexture('tag', { width: 256, height: 64 }, scene, true);
    t.hasAlpha = true;
    const g = t.getContext() as unknown as CanvasRenderingContext2D;
    g.font = '800 34px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = 'rgba(7,6,26,0.9)';
    g.strokeText(text, 128, 34);
    g.fillStyle = hot ? '#b6ff3c' : '#ffffff';
    g.fillText(text, 128, 34);
    t.update();
    const p = CreatePlane('tagp', { width: 4.6, height: 1.15 }, scene);
    p.parent = parent;
    p.position.y = 3.7;
    p.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const m = new StandardMaterial('tagm', scene);
    m.diffuseTexture = t;
    m.useAlphaFromDiffuseTexture = true;
    m.emissiveColor = Color3.White();
    m.disableLighting = true;
    p.material = m;
    bloom.addExcludedMesh(p);
  };
  const player = new TransformNode('me', scene);
  const bm = mat('me', Color3.FromHexString(BEAN_HEX[opts.color >= 0 ? opts.color % BEAN_HEX.length : 0]), 0.25);
  const body = CreateCapsule('mebody', { height: 2.1, radius: 0.85, tessellation: 14, subdivisions: 2 }, scene);
  body.parent = player;
  body.position.y = 1.05;
  body.material = bm;
  const white = mat('ew', Color3.White(), 0.6);
  const dark = mat('ed', new Color3(0.05, 0.05, 0.1), 0);
  for (const sx of [-0.33, 0.33]) {
    const w = CreateSphere('w', { diameter: 0.5, segments: 8 }, scene);
    w.parent = player;
    w.position.set(sx, 1.55, 0.7);
    w.material = white;
    const p = CreateSphere('p', { diameter: 0.24, segments: 6 }, scene);
    p.parent = player;
    p.position.set(sx, 1.55, 0.93);
    p.material = dark;
  }
  player.position.set(0, 0, -6);
  if (opts.name) tag(opts.name, player, true);

  // Other beans wander about: the island is not empty.
  const npcNames = opts.others.slice(0, 4);
  const npcs = [1, 3, 4, 6].slice(0, Math.max(npcNames.length, 2)).map((ci, n) => {
    const node = new TransformNode(`npc${n}`, scene);
    const m = mat(`nm${n}`, Color3.FromHexString(BEAN_HEX[ci]), 0.25);
    const b = CreateCapsule(`nb${n}`, { height: 2.1, radius: 0.85, tessellation: 12, subdivisions: 1 }, scene);
    b.parent = node;
    b.position.y = 1.05;
    b.material = m;
    for (const sx of [-0.33, 0.33]) {
      const w = CreateSphere('nw', { diameter: 0.5, segments: 6 }, scene);
      w.parent = node;
      w.position.set(sx, 1.55, 0.7);
      w.material = white;
      const q = CreateSphere('nq', { diameter: 0.24, segments: 5 }, scene);
      q.parent = node;
      q.position.set(sx, 1.55, 0.93);
      q.material = dark;
    }
    node.scaling.setAll(0.9);
    if (npcNames[n]) tag(npcNames[n], node, false);
    node.position.set(Math.cos(n * 1.9) * 8, 0, -2 + Math.sin(n * 1.9) * 5);
    return { node, hop: n * 2, tx: node.position.x, tz: node.position.z, slot: -1, n };
  });

  // A starry sky.
  const starM = mat('st', Color3.White(), 1);
  const star0 = CreateSphere('star0', { diameter: 0.35, segments: 3 }, scene);
  star0.material = starM;
  star0.position.y = -500;
  for (let q = 0; q < 140; q++) {
    const inst = star0.createInstance(`s${q}`);
    const a = hash(q) * Math.PI * 2;
    const el = 0.15 + hash(q + 50) * 1.1;
    const r = 160;
    inst.position.set(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r - 10, Math.sin(a) * Math.cos(el) * r);
    inst.scaling.setAll(0.6 + hash(q + 99) * 1.6);
  }

  // Fireflies over the island and a few slow clouds far below.
  const flyM = mat('fly', new Color3(1, 0.95, 0.5), 1.8);
  const flies = Array.from({ length: 22 }, (_, q) => {
    const m = CreateSphere(`ff${q}`, { diameter: 0.22, segments: 4 }, scene);
    m.material = flyM;
    return { m, a: hash(q) * 6.28, r: 3 + hash(q + 7) * 14, y: 1 + hash(q + 3) * 5, sp: 0.15 + hash(q + 11) * 0.3 };
  });
  const cloudM = mat('cloud', new Color3(0.5, 0.45, 0.8), 0.5);
  cloudM.alpha = 0.35;
  const clouds = Array.from({ length: 7 }, (_, q) => {
    const m = CreateSphere(`cl${q}`, { diameter: 14, segments: 8 }, scene);
    m.scaling.set(1.6, 0.3, 1);
    m.material = cloudM;
    m.position.set(-60 + q * 22, -18 - hash(q) * 6, 10 + hash(q + 4) * 60);
    return m;
  });

  // Dust puffs behind running feet.
  const puffM = mat('puff', new Color3(0.8, 0.9, 1), 0.8);
  puffM.alpha = 0.6;
  const puffs = Array.from({ length: 14 }, (_, q) => {
    const m = CreateSphere(`pf${q}`, { diameter: 0.7, segments: 5 }, scene);
    m.material = puffM;
    m.isVisible = false;
    return { m, age: 9 };
  });
  let puffAt = 0;
  let puffNext = 0;

  const keys = new Set<string>();
  const kd = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) keys.add(e.code);
    if (e.code === 'KeyE' && !e.repeat) emote = 1;
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.code);
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);

  let focus: GameId | null = null;
  let near: GameId | null = null;
  let target: Vector3 | null = null;
  let clock = 0;
  let facing = 0;
  let hop = 0;
  let entering = false;
  let enterT = 0;
  let emote = 0;
  const plaza: Plaza = {
    onNear: () => {},
    onEnter: () => {},
    setRooms(counts) {
      for (const p of portals) p.rooms = Math.min(6, counts[p.id] ?? 0);
    },
    select(game) {
      focus = game;
      if (game === null || game === near) return;
      target = portals.find((p) => p.id === game)?.front.clone() ?? null;
    },
    render(dt) {
      dt = Math.min(dt, 0.05);
      clock += dt;
      const kx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const kz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      let vx = 0;
      let vz = 0;
      if (!entering && (kx || kz)) {
        const l = Math.hypot(kx, kz);
        vx = (kx / l) * WALK;
        vz = (kz / l) * WALK;
        target = null;
      } else if (target) {
        const dx = target.x - player.position.x;
        const dz = target.z - player.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.25) target = null;
        else {
          vx = (dx / d) * Math.min(WALK, d * 4 + 2);
          vz = (dz / d) * Math.min(WALK, d * 4 + 2);
        }
      }
      const moving = vx !== 0 || vz !== 0;
      if (moving && clock > puffNext && !entering) {
        puffNext = clock + 0.11;
        const pf = puffs[puffAt++ % puffs.length];
        pf.age = 0;
        pf.m.position.set(player.position.x - Math.sin(facing) * 0.6, 0.35, player.position.z - Math.cos(facing) * 0.6);
      }
      if (moving) {
        player.position.x += vx * dt;
        player.position.z += vz * dt;
        const r = Math.hypot(player.position.x, player.position.z);
        if (r > ISLAND_R - 1.5) {
          player.position.x *= (ISLAND_R - 1.5) / r;
          player.position.z *= (ISLAND_R - 1.5) / r;
        }
        facing = Math.atan2(vx, vz);
        hop += dt * 12;
      } else hop *= 0.9;
      player.rotation.y += Math.atan2(Math.sin(facing - player.rotation.y), Math.cos(facing - player.rotation.y)) * Math.min(1, dt * 14);
      if (!entering) player.position.y = Math.abs(Math.sin(hop)) * (moving ? 0.9 : 0);
      // E: a happy flip.
      if (emote > 0) {
        emote += dt * 1.6;
        const q = Math.min(1, emote - 1 > 0 ? emote - 1 : 0);
        player.position.y += Math.sin(q * Math.PI) * 2.6;
        body.rotation.x = q * Math.PI * 2;
        if (q >= 1) {
          emote = 0;
          body.rotation.x = 0;
        }
      }
      for (const pf of puffs) {
        pf.age += dt;
        const k2 = pf.age / 0.6;
        pf.m.isVisible = k2 < 1;
        if (k2 < 1) {
          pf.m.scaling.setAll(0.5 + k2 * 1.6);
          pf.m.position.y += dt * 1.4;
          puffM.alpha = 0.5;
        }
      }
      for (const nb of npcs) {
        // New target every few seconds, picked from a fixed pattern.
        const slot = Math.floor(clock / (3 + nb.n) + nb.n * 5);
        if (slot !== nb.slot) {
          nb.slot = slot;
          const a = hash(slot * 7 + nb.n) * Math.PI * 2;
          const r = 3 + hash(slot * 3 + nb.n) * 9;
          nb.tx = Math.cos(a) * r;
          nb.tz = Math.sin(a) * r - 2;
        }
        const dx = nb.tx - nb.node.position.x;
        const dz = nb.tz - nb.node.position.z;
        const d = Math.hypot(dx, dz);
        const go = d > 0.4;
        if (go) {
          nb.node.position.x += (dx / d) * 4.5 * dt;
          nb.node.position.z += (dz / d) * 4.5 * dt;
          nb.node.rotation.y += Math.atan2(Math.sin(Math.atan2(dx, dz) - nb.node.rotation.y), Math.cos(Math.atan2(dx, dz) - nb.node.rotation.y)) * Math.min(1, dt * 10);
          nb.hop += dt * 10;
        }
        nb.node.position.y = go ? Math.abs(Math.sin(nb.hop)) * 0.7 : 0;
      }
      // Walking into a portal: the bean spins up into the swirl.
      if (entering) {
        enterT += dt;
        const q = Math.min(1, enterT / 0.5);
        player.position.y = q * 3.2;
        player.scaling.setAll(1 - q * 0.9);
        player.rotation.y += dt * 18;
      } else if (player.scaling.x < 1) player.scaling.setAll(Math.min(1, player.scaling.x + dt * 3));
      // Which portal is the bean near, and did it walk in?
      let best: Portal | null = null;
      let bd = Infinity;
      for (const p of portals) {
        const d = Math.hypot(p.pos.x - player.position.x, p.pos.z - player.position.z);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best && bd < NEAR && best.id !== near) {
        near = best.id;
        if (kx || kz) plaza.onNear(best.id);
      } else if (bd >= NEAR + 1) near = null;
      if (best && bd < ENTER && (kx || kz) && !entering) {
        entering = true;
        enterT = 0;
        const id = best.id;
        setTimeout(() => plaza.onEnter(id), 450);
        setTimeout(() => {
          entering = false;
          player.position.set(0, 0, -6);
          target = null;
        }, 1800);
      }
      for (const p of portals) {
        const on = p.id === (near ?? focus) ? 1 : 0;
        p.lit += (on - p.lit) * Math.min(1, dt * 6);
        p.swirl.rotation.z += dt * (1 + p.lit * 4);
        p.ring.rotation.y += dt * (0.4 + p.lit * 2);
        p.ring.scaling.setAll(1 + p.lit * 0.12 + Math.sin(clock * 3) * 0.015);
        p.glow.intensity = 0.3 + p.lit * 1.1;
        for (const [q, o] of p.orbs.entries()) {
          const on = q < p.rooms;
          o.isVisible = on || o.scaling.x > 0.05;
          o.scaling.setAll(o.scaling.x + ((on ? 1 : 0) - o.scaling.x) * Math.min(1, dt * 6));
          const a = clock * 1.3 + (q / Math.max(1, p.rooms)) * Math.PI * 2;
          o.position.set(Math.cos(a) * 3.8, 7 + Math.sin(a * 2) * 0.4, Math.sin(a) * 0.9);
        }
        const mi = p.minis;
        p.mini.scaling.setAll(0.85 + p.lit * 0.75);
        p.mini.rotation.y += dt * (0.5 + p.lit * 1.6);
        p.mini.position.y = 3.6 + Math.sin(clock * 1.6 + p.pos.x) * 0.15;
        for (const r of mi.runners) {
          const a = clock * r.sp + r.ph;
          const h = Math.abs(Math.sin(clock * 5 + r.ph));
          r.node.position.set(Math.cos(a) * r.r, h * 0.35, Math.sin(a) * r.r);
          r.node.rotation.y = -a + (r.sp > 0 ? 0 : Math.PI) - Math.PI / 2 * (r.sp > 0 ? 1 : -1);
        }
        for (const [q, st] of mi.spinners.entries()) {
          st.rotation.y += dt * 2.5;
          st.position.y = 0.55 + Math.sin(clock * 2 + q) * 0.1;
        }
        if (mi.bar) mi.bar.rotation.y = clock * 1.4;
        mi.props?.(clock);
        if (p.id === 'collapse') {
          for (const t of mi.tiles) {
            const cyc = 6 + hash(t.seed) * 5;
            const ph = ((clock + hash(t.seed + 1) * cyc) % cyc) / cyc;
            const warn = ph > 0.6 && ph < 0.78;
            const fall = ph >= 0.78 && ph < 0.97;
            t.mesh.position.y = fall ? -0.2 - (ph - 0.78) * 9 : -0.2;
            t.mesh.visibility = fall ? Math.max(0, 1 - (ph - 0.78) * 6) : 1;
            const c = warn || fall ? WARN : t.base;
            t.mat.diffuseColor.copyFrom(c);
            t.mat.emissiveColor.copyFrom(c.scale(warn ? 0.5 : 0.2));
          }
        }
      }
      for (const f of flies) {
        f.a += dt * f.sp;
        f.m.position.set(Math.cos(f.a) * f.r, f.y + Math.sin(clock * 1.5 + f.r) * 0.5, Math.sin(f.a) * f.r);
      }
      for (const c of clouds) {
        c.position.x += dt * 1.2;
        if (c.position.x > 80) c.position.x = -80;
      }
      for (const [i, c] of crystals.entries()) {
        c.rotation.y += dt * (0.4 + (i % 3) * 0.3);
        c.position.y += Math.sin(clock + i) * dt * 0.4;
      }
      // Camera: behind the bean, a little above, following smoothly.
      const t = cam.target;
      const fp = portals.find((q) => q.id === (near ?? focus));
      const lookX = player.position.x * 0.8 + (!moving && fp ? fp.pos.x * 0.25 : 0);
      t.x += (lookX - t.x) * Math.min(1, dt * 3);
      t.z += (player.position.z * 0.8 + 5 - t.z) * Math.min(1, dt * 3);
      t.y = 2;
      cam.alpha = -Math.PI / 2 + (player.position.x * 0.012);
      cam.beta = 0.86;
      scene.render();
    },
    dispose() {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      scene.dispose();
    },
  };
  return plaza;
}
