import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder.js';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { BODY_RADIUS, EVENT_GOLD, EVENT_QUAKE, EVENT_WIND, WIND_DIRS, GRAVITY, SWEEP_HALF_WIDTH, SWEEP_HUB, SWEEP_REACH, sweepBars, TILE_DWELL_TICKS, TILE_ICE, TILE_PAD, TILE_SHAKE_TICKS, TILE_SIZE, tileCenterX, tileCenterZ, wrapAngle, type RoundEvent } from '@starlight/party-sim';
import { BEAN_HEX, TEAM_HEX } from './palette';
import { createBombView } from './bombView';
import { createSoccerView } from './soccerView';
import type { Playable } from './playable';

/** Half the width of the ground the camera frames at the middle of the arena, m. */
const VIEW_HALF_WIDTH = 15;
const CAMERA_FOV = 0.66;
const CAMERA_PITCH = (55 * Math.PI) / 180;

/** One colour per player (the first is the local player). */
const BEAN_COLORS = BEAN_HEX.map((h) => Color3.FromHexString(h));
/** Floor tiles take three colours in a repeating pattern. */
const TILE_COLORS = ['#7fd6c2', '#5fbfae', '#98e0cf'].map((h) => Color3.FromHexString(h));
/** The football pitch is mown in stripes. */
const GRASS_COLORS = ['#6fcf67', '#5fbf5a'].map((h) => Color3.FromHexString(h));
const TEAM_COLORS = TEAM_HEX.map((h) => Color3.FromHexString(h));
const TILE_WARN = new Color3(1, 0.42, 0.22);
const ICE_COLORS = ['#cdeeff', '#b4e1fa', '#dff5ff'].map((h) => Color3.FromHexString(h));
const PAD_COLOR = Color3.FromHexString('#ffb23e');
const TILE_GAP = 0.06;
const TILE_THICK = 0.6;

interface TileView {
  mesh: Mesh;
  mat: StandardMaterial;
  base: Color3;
  kind: number;
  /** Falling after the tile is gone: cosmetic only. */
  fallY: number;
  fallV: number;
  falling: boolean;
  /** Whose colour it shows (the paint game), and 1 right after it changed, fading out. */
  owner: number;
  pop: number;
}

interface BeanView {
  aura: Mesh;
  root: TransformNode;
  body: Mesh;
  mat: StandardMaterial;
  phase: number;
  shove: number;
  /** 1 right after a dash, fading out. */
  dash: number;
  /** A faint streak behind the bean while it dashes. */
  trail: Mesh;
  /** Smoothed visual facing, rad. */
  facing: number;
  spin: number;
}

export interface View {
  render(game: Playable, frameSec: number): void;
  dispose(): void;
  scene: Scene;
  /** Called for every event of the round as it is drawn, with whether it is about the local player (for sounds). */
  onGameEvent: ((e: RoundEvent, mine: boolean) => void) | null;
}

export function createView(engine: AbstractEngine): View {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.56, 0.72, 0.93, 1);

  const hooks: { onGameEvent: View['onGameEvent'] } = { onGameEvent: null };
  const camera = new FreeCamera('cam', new Vector3(0, 0, 0), scene);
  camera.fov = CAMERA_FOV;
  camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
  camera.minZ = 1;
  camera.maxZ = 250;
  const dist = VIEW_HALF_WIDTH / Math.tan(CAMERA_FOV / 2);
  camera.position.set(0, dist * Math.sin(CAMERA_PITCH), -dist * Math.cos(CAMERA_PITCH));
  camera.setTarget(Vector3.Zero());

  const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
  sky.intensity = 0.55;
  sky.diffuse = new Color3(0.95, 0.97, 1);
  sky.groundColor = new Color3(0.55, 0.5, 0.45);
  const sun = new DirectionalLight('sun', new Vector3(-0.45, -1, 0.35).normalize(), scene);
  sun.position = new Vector3(18, 40, -14);
  sun.intensity = 0.85;
  const shadows = new ShadowGenerator(1024, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.001;
  shadows.darkness = 0.35;

  const eyeWhite = new StandardMaterial('eyeWhite', scene);
  eyeWhite.diffuseColor = new Color3(1, 1, 1);
  eyeWhite.specularColor = Color3.Black();
  const eyeDark = new StandardMaterial('eyeDark', scene);
  eyeDark.diffuseColor = new Color3(0.08, 0.08, 0.12);
  eyeDark.specularColor = Color3.Black();

  let tiles: TileView[] = [];
  let beans: BeanView[] = [];
  let built = -1;
  let marks: Mesh[] = [];
  let starMeshes: Mesh[] = [];
  let barMeshes: Mesh[] = [];
  const starMat = new StandardMaterial('starMat', scene);
  starMat.diffuseColor = new Color3(1, 0.82, 0.2);
  starMat.emissiveColor = new Color3(0.55, 0.4, 0.05);
  starMat.specularColor = Color3.Black();
  // Power-ups: a gem on the floor per kind, and an aura on the bean that holds one.
  const POWER_RGB = [new Color3(1, 1, 1), new Color3(0.2, 0.9, 1), new Color3(0.55, 0.75, 1), new Color3(1, 0.5, 0.15)];
  const itemMats = POWER_RGB.map((c, i) => {
    const m = new StandardMaterial(`itemMat${i}`, scene);
    m.diffuseColor = c;
    m.emissiveColor = c.scale(0.7);
    m.specularColor = Color3.Black();
    return m;
  });
  // Mid-round events: wind streaks drift across the arena while it blows.
  const windMat = new StandardMaterial('windMat', scene);
  windMat.emissiveColor = new Color3(0.8, 0.95, 1);
  windMat.disableLighting = true;
  windMat.alpha = 0.55;
  const trailMat = new StandardMaterial('trailMat', scene);
  trailMat.emissiveColor = new Color3(0.8, 0.95, 1);
  trailMat.disableLighting = true;
  trailMat.alpha = 0.4;
  const STREAKS = 26;
  const streaks = Array.from({ length: STREAKS }, (_, k) => {
    const m = CreateBox(`wind${k}`, { width: 0.05, height: 0.03, depth: 1 }, scene);
    m.material = windMat;
    m.isPickable = false;
    m.setEnabled(false);
    return { m, x: (Math.random() - 0.5) * 22, z: (Math.random() - 0.5) * 22, speed: 9 + Math.random() * 7, len: 0.9 + Math.random() * 1.6, y: 0.4 + Math.random() * 1.8 };
  });
  const camBase = camera.position.clone();
  // The leader of the star game wears a crown: everyone can see who to push toward the rim.
  const crownMat = new StandardMaterial('crownMat', scene);
  crownMat.diffuseColor = new Color3(1, 0.8, 0.15);
  crownMat.emissiveColor = new Color3(0.8, 0.55, 0.05);
  crownMat.specularColor = Color3.Black();
  const crown = CreateCylinder('crown', { height: 0.4, diameterTop: 0.7, diameterBottom: 0.45, tessellation: 5 }, scene);
  crown.material = crownMat;
  crown.isPickable = false;
  crown.setEnabled(false);
  const auraMat = new StandardMaterial('auraMat', scene);
  auraMat.alpha = 0.28;
  auraMat.specularColor = Color3.Black();
  auraMat.backFaceCulling = false;
  const bombView = createBombView(scene, shadows);
  const soccerView = createSoccerView(scene, shadows);
  const teamMats = TEAM_COLORS.map((c, k) => {
    const m = new StandardMaterial(`teamMat${k}`, scene);
    m.diffuseColor = c;
    m.emissiveColor = c.scale(0.55);
    m.specularColor = Color3.Black();
    m.alpha = 0.75;
    return m;
  });
  const tileColor = (game: Playable, i: number, j: number): Color3 => (game.game === 'soccer' ? GRASS_COLORS[i % 2] : TILE_COLORS[(i + 2 * j) % TILE_COLORS.length]);
  let itemMeshes: Mesh[] = [];
  // Compile the materials that only show up mid-round now, so the first power-up does not hitch a frame.
  const warm = CreateBox('warm', { size: 0.01 }, scene);
  warm.position.y = -100;
  for (const m of [...itemMats, auraMat, windMat, trailMat, crownMat]) void m.forceCompilationAsync(warm).catch(() => {});
  scene.skipPointerMovePicking = true;
  const barMat = new StandardMaterial('barMat', scene);
  barMat.diffuseColor = new Color3(0.95, 0.4, 0.25);
  barMat.specularColor = Color3.Black();

  const clear = () => {
    for (const t of tiles) {
      t.mesh.dispose();
      t.mat.dispose();
    }
    for (const b of beans) {
      b.root.dispose(false, true);
      b.mat.dispose();
    }
    for (const m of marks) m.dispose();
    for (const m of starMeshes) m.dispose();
    for (const m of itemMeshes) m.dispose();
    for (const m of barMeshes) m.dispose();
    marks = [];
    starMeshes = [];
    itemMeshes = [];
    barMeshes = [];
    tiles = [];
    beans = [];
  };

  const build = (game: Playable) => {
    clear();
    tiles = game.tiles.map((t, k) => {
      const mesh = CreateBox(`tile${k}`, { width: TILE_SIZE - TILE_GAP, depth: TILE_SIZE - TILE_GAP, height: TILE_THICK }, scene);
      mesh.position.set(tileCenterX(t.i), -TILE_THICK / 2, tileCenterZ(t.j));
      const mat = new StandardMaterial(`tileMat${k}`, scene);
      const base = tileColor(game, t.i, t.j);
      mat.diffuseColor = base.clone();
      mat.specularColor = Color3.Black();
      mesh.material = mat;
      mesh.receiveShadows = true;
      // A hole from the start of the round (the layout) is simply not there, instead of falling away in front of the players.
      const hole = t.state === 'gone';
      if (hole) mesh.setEnabled(false);
      return { mesh, mat, base, kind: 0, fallY: hole ? -30 : 0, fallV: 0, falling: hole, owner: -1, pop: 0 };
    });
    beans = game.bodies.map((b, k) => {
      const root = new TransformNode(`bean${k}`, scene);
      const mat = new StandardMaterial(`beanMat${k}`, scene);
      // In a team game the bean wears its team's colour and keeps its own as a headband.
      mat.diffuseColor = TEAM_COLORS[b.team] ?? BEAN_COLORS[b.color % BEAN_COLORS.length];
      mat.specularColor = new Color3(0.25, 0.25, 0.25);
      mat.specularPower = 48;
      const body = CreateCapsule(`beanBody${k}`, { radius: BODY_RADIUS, height: 1.3, tessellation: 20, subdivisions: 4 }, scene);
      body.material = mat;
      body.parent = root;
      body.position.y = 0.65;
      shadows.addShadowCaster(body);
      for (const side of [-1, 1]) {
        const white = CreateSphere(`eye${k}${side}`, { diameter: 0.24, segments: 10 }, scene);
        white.material = eyeWhite;
        white.parent = body;
        white.position.set(side * 0.16, 0.22, 0.34);
        const pupil = CreateSphere(`pupil${k}${side}`, { diameter: 0.12, segments: 8 }, scene);
        pupil.material = eyeDark;
        pupil.parent = body;
        pupil.position.set(side * 0.16, 0.22, 0.44);
      }
      if (b.team >= 0) {
        const band = CreateTorus(`band${k}`, { diameter: BODY_RADIUS * 1.96, thickness: 0.13, tessellation: 24 }, scene);
        const bandMat = new StandardMaterial(`bandMat${k}`, scene);
        bandMat.diffuseColor = BEAN_COLORS[b.color % BEAN_COLORS.length];
        bandMat.emissiveColor = bandMat.diffuseColor.scale(0.25);
        bandMat.specularColor = Color3.Black();
        band.material = bandMat;
        band.parent = body;
        band.position.y = 0.4;
        const spot = CreateDisc(`team${k}`, { radius: 0.78, tessellation: 28 }, scene);
        spot.material = teamMats[b.team];
        spot.parent = root;
        spot.position.y = 0.03;
        spot.rotation.x = Math.PI / 2;
      }
      if (b.mine) {
        // A small cone above the head, point down, so you can find yourself in a crowd.
        const mark = CreateCylinder('you', { height: 0.45, diameterTop: 0.5, diameterBottom: 0, tessellation: 4 }, scene);
        mark.material = eyeWhite;
        mark.parent = root;
        mark.position.y = 1.95;
        marks.push(mark);
      }
      const aura = CreateSphere(`aura${k}`, { diameter: 1.9, segments: 14 }, scene);
      aura.material = auraMat;
      aura.parent = root;
      aura.position.y = 0.7;
      aura.isPickable = false;
      aura.setEnabled(false);
      const trail = CreateBox(`trail${k}`, { width: 0.7, height: 0.06, depth: 1 }, scene);
      trail.material = trailMat;
      trail.parent = root;
      trail.position.set(0, 0.3, -1.1);
      trail.isPickable = false;
      trail.setEnabled(false);
      return { aura, root, body, mat, phase: 0, shove: 0, dash: 0, trail, facing: b.facing, spin: 0 };
    });
    if (game.game === 'sweep') {
      barMeshes = [0, 1].map((k) => {
        const len = SWEEP_REACH - SWEEP_HUB;
        const m = CreateBox(`bar${k}`, { width: SWEEP_HALF_WIDTH * 2, height: 0.5, depth: len }, scene);
        m.material = barMat;
        shadows.addShadowCaster(m);
        return m;
      });
    }
    built = game.generation;
  };

  const startFall = (t: TileView) => {
    t.falling = true;
    t.fallY = 0;
    t.fallV = 0;
  };

  const onEvent = (game: Playable, e: RoundEvent) => {
    if (e.t === 'shove') {
      const k = game.bodies.findIndex((b) => b.id === e.id);
      if (k >= 0 && beans[k]) beans[k].shove = 1;
    } else if (e.t === 'dash') {
      const k = game.bodies.findIndex((b) => b.id === e.id);
      if (k >= 0 && beans[k]) beans[k].dash = 1;
    } else if (e.t === 'boom') bombView.boom(e.x, e.z);
    else if (e.t === 'goal') soccerView.goal(e.team);
  };

  const render = (game: Playable, frameSec: number) => {
    if (built !== game.generation) build(game);
    const dt = Math.min(0.1, Math.max(0, frameSec));
    for (const e of game.takeEvents()) {
      onEvent(game, e);
      if (hooks.onGameEvent) hooks.onGameEvent(e, 'id' in e && game.bodies.some((b) => b.mine && b.id === e.id));
    }
    const now = performance.now() / 1000;

    game.tiles.forEach((t, k) => {
      const v = tiles[k];
      // What the tile is made of arrives with the snapshots, so look again whenever it differs.
      if (v.kind !== t.kind) {
        v.kind = t.kind;
        v.base = t.kind === TILE_ICE ? ICE_COLORS[(t.i + 2 * t.j) % ICE_COLORS.length] : t.kind === TILE_PAD ? PAD_COLOR : tileColor(game, t.i, t.j);
        v.mat.specularColor = t.kind === TILE_ICE ? new Color3(0.7, 0.8, 0.9) : Color3.Black();
        v.mat.emissiveColor = t.kind === TILE_PAD ? PAD_COLOR.scale(0.35) : Color3.Black();
      }
      if (t.state === 'solid') {
        // Lingering warms the tile a little, before it starts to shake.
        Color3.LerpToRef(v.base, TILE_WARN, Math.min(1, t.dwell / TILE_DWELL_TICKS) * 0.35, v.mat.diffuseColor);
        if (t.owner !== v.owner) {
          v.owner = t.owner;
          v.pop = 1;
        }
        const painter = t.owner >= 0 ? game.bodies[t.owner] : undefined;
        // Paint: the bean's colour, a shade darker so the bean stands out on its own floor, bright for a moment when fresh.
        if (painter) {
          Color3.LerpToRef(BEAN_COLORS[painter.color % BEAN_COLORS.length], v.base, 0.18, v.mat.diffuseColor);
          v.mat.diffuseColor.scaleToRef(0.84 + 0.12 * v.pop, v.mat.diffuseColor);
        }
        // A pad glows, in the colour it is painted, or the orange would make everybody's paint look yellow.
        if (t.kind === TILE_PAD) (painter ? v.mat.diffuseColor : PAD_COLOR).scaleToRef(0.35, v.mat.emissiveColor);
        v.pop = Math.max(0, v.pop - dt / 0.3);
        v.mesh.position.set(tileCenterX(t.i), -TILE_THICK / 2 + Math.sin(v.pop * Math.PI) * 0.14, tileCenterZ(t.j));
      } else if (t.state === 'shaking') {
        const p = 1 - t.timer / TILE_SHAKE_TICKS;
        const amp = 0.015 + 0.07 * p;
        Color3.LerpToRef(v.base, TILE_WARN, Math.min(1, p * 1.2), v.mat.diffuseColor);
        v.mesh.position.set(tileCenterX(t.i) + Math.sin(now * 70 + k) * amp, -TILE_THICK / 2 - p * 0.05, tileCenterZ(t.j) + Math.cos(now * 61 + k * 2) * amp);
      } else {
        if (!v.falling) startFall(v);
        v.fallV -= GRAVITY * dt;
        v.fallY += v.fallV * dt;
        v.mesh.position.y = -TILE_THICK / 2 + v.fallY;
        v.mesh.rotation.x += dt * 1.6;
        v.mesh.rotation.z += dt * 1.1;
        if (v.fallY < -25) v.mesh.setEnabled(false);
      }
    });

    // Stars turn and bob; the set follows what the server says is on the floor.
    while (starMeshes.length < game.stars.length) {
      const m = CreatePolyhedron(`star${starMeshes.length}`, { type: 1, size: 0.38 }, scene);
      m.material = starMat;
      m.scaling.y = 1.5;
      shadows.addShadowCaster(m);
      starMeshes.push(m);
    }
    starMeshes.forEach((m, k) => {
      const st = game.stars[k];
      m.setEnabled(!!st);
      if (!st) return;
      m.position.set(st.x, 0.75 + Math.sin(now * 3 + k) * 0.12, st.z);
      m.rotation.y = now * 2 + k;
    });
    // Power-ups hover and turn, each kind in its own colour and shape.
    while (itemMeshes.length < game.items.length) {
      const m = CreateBox(`item${itemMeshes.length}`, { size: 0.55 }, scene);
      shadows.addShadowCaster(m);
      itemMeshes.push(m);
    }
    itemMeshes.forEach((m, k) => {
      const it = game.items[k];
      m.setEnabled(!!it);
      if (!it) return;
      m.material = itemMats[it.kind] ?? itemMats[0];
      m.position.set(it.x, 0.8 + Math.sin(now * 3.2 + k) * 0.14, it.z);
      m.rotation.set(now * 1.4, now * 2.1 + k, now * 0.9);
      m.scaling.setAll(it.kind === 2 ? 1.25 : it.kind === 3 ? 1.1 : 0.95);
    });
    // The star leader: strictly ahead of everyone, and holding something.
    let leader: (typeof game.bodies)[number] | null = null;
    if (game.game === 'stars') {
      const top = Math.max(0, ...game.bodies.map((b) => b.score));
      const lead = game.bodies.filter((b) => b.score === top);
      if (top > 0 && lead.length === 1 && lead[0].alive) leader = lead[0];
    }
    crown.setEnabled(!!leader);
    if (leader) {
      crown.position.set(leader.x, leader.y + 2.35 + Math.sin(now * 4) * 0.06, leader.z);
      crown.rotation.y = now * 1.6;
    }
    // Wind: streaks slide along the blowing direction and start over at the upwind edge.
    const ev = game.event;
    const wind = ev.kind === EVENT_WIND ? WIND_DIRS[ev.dir] : undefined;
    for (const s of streaks) {
      s.m.setEnabled(!!wind);
      if (!wind) continue;
      s.x += wind[0] * s.speed * dt;
      s.z += wind[1] * s.speed * dt;
      if (Math.abs(s.x) > 13 || Math.abs(s.z) > 13) {
        const side = Math.random() * 24 - 12;
        s.x = wind[0] !== 0 ? -wind[0] * 12.5 + (wind[1] !== 0 ? side * Math.abs(wind[1]) : 0) : side;
        s.z = wind[1] !== 0 ? -wind[1] * 12.5 + (wind[0] !== 0 ? side * Math.abs(wind[0]) : 0) : side;
      }
      s.m.position.set(s.x, s.y, s.z);
      s.m.rotation.y = Math.atan2(wind[0], wind[1]);
      s.m.scaling.z = s.len;
    }
    // Quake: the whole picture trembles. Gold: the stars swell and glow.
    if (ev.kind === EVENT_QUAKE) camera.position.set(camBase.x + Math.sin(now * 61) * 0.07, camBase.y + Math.sin(now * 53) * 0.07, camBase.z);
    else camera.position.copyFrom(camBase);
    bombView.render(game, now, dt);
    soccerView.render(game, dt);
    if (bombView.shake > 0) camera.position.addInPlaceFromFloats(Math.sin(now * 71) * 0.22 * bombView.shake, Math.sin(now * 59) * 0.22 * bombView.shake, 0);
    const gold = ev.kind === EVENT_GOLD;
    starMat.emissiveColor.set(gold ? 0.95 : 0.55, gold ? 0.7 : 0.4, gold ? 0.1 : 0.05);
    for (const m of starMeshes) {
      m.scaling.x = m.scaling.z = gold ? 1.45 : 1;
    }
    if (barMeshes.length > 0) {
      const bars = sweepBars(Math.max(0, game.roundTick));
      barMeshes.forEach((m, k) => {
        const bar = bars[k];
        m.position.set((bar.x0 + bar.x1) / 2, 0.25, (bar.z0 + bar.z1) / 2);
        m.rotation.y = bar.angle;
      });
    }

    game.bodies.forEach((b, k) => {
      const v = beans[k];
      if (!v) return;
      const f = b.facing;
      v.root.position.set(b.x, b.y, b.z);
      // Ease the drawn facing so a sharp turn reads as a turn, not a snap.
      v.facing = wrapAngle(v.facing + wrapAngle(f - v.facing) * Math.min(1, dt * 18));
      v.root.rotation.y = v.facing;

      const speed = Math.hypot(b.vx, b.vz);
      const run = b.grounded ? Math.min(1, speed / 3) : 0;
      v.phase += speed * dt * 1.7;
      v.shove = Math.max(0, v.shove - dt / 0.25);
      v.dash = Math.max(0, v.dash - dt / 0.35);
      v.trail.setEnabled(v.dash > 0);
      if (v.dash > 0) v.trail.scaling.set(1, 1, 0.4 + 1.8 * v.dash);
      const bob = Math.abs(Math.sin(v.phase)) * 0.07 * run;
      v.body.position.y = 0.65 + bob;
      v.body.rotation.x = Math.min(speed, 7) * 0.045;
      v.body.scaling.set(1 - 0.12 * v.shove + 0.04 * Math.sin(v.phase * 2) * run, 1 - 0.04 * run, 1 + 0.35 * v.shove + 0.5 * v.dash);
      if (!b.grounded) {
        v.spin += dt * 5;
        v.body.rotation.z = Math.sin(v.spin) * 0.5;
        v.body.rotation.x = 0.4 + v.spin * 0.6;
      } else {
        v.spin = 0;
        v.body.rotation.z = 0;
      }
      // Out of the round is out of the picture: a fallen bean stops at the elimination depth, a blown-up one where it stood.
      v.root.setEnabled(b.alive && b.y > -14);
      // The aura shows the power held, and blinks when it is about to run out.
      const has = b.alive && b.power > 0;
      v.aura.setEnabled(has);
      if (has) {
        const c = POWER_RGB[b.power] ?? POWER_RGB[0];
        auraMat.diffuseColor = c;
        auraMat.emissiveColor = c.scale(0.8);
        const ending = b.powerLeft < 45;
        v.aura.visibility = ending ? 0.4 + 0.6 * Math.abs(Math.sin(now * 14)) : 1;
        v.aura.scaling.setAll(1 + Math.sin(now * 6) * 0.05 + (b.power === 3 ? 0.15 : 0));
      }
      if (b.mine && marks[0]) {
        marks[0].position.y = (b.carry ? 2.95 : 1.95) + Math.sin(now * 5) * 0.08;
        marks[0].rotation.y = now * 2;
        marks[0].setEnabled(b.alive);
      }
    });
  };

  return {
    scene,
    render,
    get onGameEvent() {
      return hooks.onGameEvent;
    },
    set onGameEvent(f) {
      hooks.onGameEvent = f;
    },
    dispose() {
      clear();
      scene.dispose();
    },
  };
}
