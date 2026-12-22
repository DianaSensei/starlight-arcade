import { createEngine } from '@starlight/render-babylon/engine';
import '@fontsource-variable/baloo-2';
import './ui/css/base.css';
import './ui/css/hud.css';
import './ui/css/launcher.css';
import './ui/css/party.css';
import { UiRoot } from './ui/root';
import { installNav } from './ui/nav';
import { showLauncher } from './ui/launcher/shell';
import type { LaunchChoice, PublicRoom } from './ui/launcher/ctx';
import { LauncherStore, QUALITY_PIXEL_CAP } from './store';
import { History, RoundKeeper } from './history';
import { createPartyScene } from './partyScene';
import { generateRoomCode, normalizeRoomCode, PartyClient } from '@starlight/party-net';
import { LocalGame } from './game';
import { Keyboard } from './input';
import { createLoopback } from './loopback';
import { OnlineGame } from './online';
import type { Playable } from './playable';
import { gameFromQuery, GAMES, gameInfo } from './games';
import { defaultServerBase, parseRooms, roomsUrl, roomUrl } from './menu';
import { SocketLink } from './socket';
import { createView } from './view';
import { takePortraits } from './portraits';
import { PreviewRecorder, wanderInput } from './record';
import { Sfx } from './sfx';
import { createStage, type Stage } from './stage3d';
import { createPlaza } from './plaza3d';
import { TICK_HZ, type GameId } from '@starlight/party-sim';
import { blinkRate } from './bombView';
import { LOOKS, type Look } from './store';

const safeStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** The server's public room list, or null when it cannot be reached in time. */
async function fetchRooms(url: string): Promise<PublicRoom[] | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.ok ? parseRooms(await res.json()) : null;
  } catch {
    return null;
  }
}

/** A seed for a new round. The simulation itself never draws random numbers outside the seed. */
const freshSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];

async function main(): Promise<void> {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const uiEl = document.getElementById('ui') as HTMLElement;
  // Fixed draw size: no automatic resolution changes.
  const { engine } = await createEngine(canvas, 'webgl');
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));

  const query = new URLSearchParams(location.search);
  const randomName = () => `Bean ${Math.floor(Math.random() * 90 + 10)}`;
  const typedName = (query.get('name') ?? '').trim().slice(0, 16);
  const server = query.get('server') ?? defaultServerBase(location);
  const sim = query.get('sim');
  const record = query.get('record');
  const explicit = query.get('online') !== null || sim !== null || query.has('bots') || record !== null;
  const wantGame = gameFromQuery(query.get('game'));
  /** Back to the first screen: the simplest correct way to drop a room and its socket. */
  const leave = () => {
    window.history.replaceState(null, '', location.pathname);
    location.reload();
  };

  const store = new LauncherStore(safeStorage());
  const history = new History(safeStorage());
  if (store.profile.name === '' && typedName) store.setProfile({ name: typedName });
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, QUALITY_PIXEL_CAP[store.settings.quality]));
  const ui = new UiRoot(uiEl);
  void takePortraits(engine).catch((e: unknown) => console.warn('[party] no portraits', e));
  // The look of the home screen: ?look= wins over the saved choice. Sound follows the setting.
  const wantLook = query.get('look');
  const look: Look = LOOKS.includes(wantLook as Look) ? (wantLook as Look) : store.settings.look;
  document.body.dataset.look = look;
  const sfx = new Sfx();
  sfx.enabled = store.settings.sound;
  let lastTick: Element | null = null;
  uiEl.addEventListener('focusin', (e) => {
    sfx.enabled = store.settings.sound;
    const b = (e.target as Element | null)?.closest('button');
    if (b && b !== lastTick) sfx.tick();
    lastTick = b ?? null;
  });
  uiEl.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('button')) sfx.ok();
  });
  // Arrow keys and a gamepad move the focus on every menu screen; Esc / B goes back (closes a panel, or opens the pause menu).
  installNav(uiEl, () => {
    const open = uiEl.querySelector<HTMLElement>('.sheet');
    if (open && open.style.display !== 'none') open.querySelector<HTMLElement>('.sheet__close')?.click();
  });

  let choice: LaunchChoice | null = null;
  if (!explicit) {
    // No mode in the address: the launcher. A shared link carries ?room=CODE.
    let stage: Stage | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    if (look === 'stage' || look === 'plaza') {
      if (look === 'plaza') {
        const plaza = createPlaza(engine, { color: store.profile.color, name: store.profile.name, others: store.recent.map((r) => r.name) });
        plaza.onNear = (g) => [...uiEl.querySelectorAll<HTMLElement>('.gtile')].find((t) => t.title === gameInfo(g).name)?.dispatchEvent(new Event('pick'));
        plaza.onEnter = () => uiEl.querySelector<HTMLElement>('.home__play')?.click();
        stage = plaza;
        // Open rooms show as orbs over their portal; refreshed while the launcher is up.
        const poll = async () => {
          const rooms = await fetchRooms(roomsUrl(server));
          const counts: Partial<Record<GameId, number>> = {};
          for (const r of rooms ?? []) counts[r.game] = (counts[r.game] ?? 0) + 1;
          plaza.setRooms(counts);
        };
        void poll();
        const timer = setInterval(() => (document.body.dataset.look === undefined ? clearInterval(timer) : void poll()), 6000);
        pollTimer = timer;
      } else stage = createStage(engine);
      const s = stage;
      let t = performance.now();
      engine.runRenderLoop(() => {
        const n = performance.now();
        s.render((n - t) / 1000);
        t = n;
      });
    }
    choice = await showLauncher(uiEl, {
      onFocus: (g) => stage?.select(g),
      store,
      history,
      inviteCode: normalizeRoomCode(query.get('room') ?? '') ?? '',
      rooms: () => fetchRooms(roomsUrl(server)),
      toast: (t) => ui.toasts.show(t),
    });
    store.setProfile({});
    if (pollTimer) clearInterval(pollTimer);
    if (stage) {
      engine.stopRenderLoop();
      stage.dispose();
    }
  }
  const profile = store.profile;
  const name = explicit ? typedName || profile.name || randomName() : profile.name;
  const color = profile.color >= 0 ? profile.color : undefined;
  ui.showStats = store.settings.showFps;
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, QUALITY_PIXEL_CAP[store.settings.quality]));

  let onlineUrl = query.get('online');
  let roomCode: string | null = null;
  let isPublic = false;
  let startGame = wantGame;
  if (choice && choice.kind !== 'solo') {
    roomCode = choice.kind === 'create' ? generateRoomCode(Math.random) : choice.code;
    onlineUrl = roomUrl(server, roomCode);
    if (choice.kind === 'create') {
      isPublic = choice.isPublic;
      startGame = choice.game;
    }
    window.history.replaceState(null, '', `?room=${roomCode}`);
  }
  if (choice?.kind === 'solo') startGame = choice.game;
  const inviteLink = roomCode ? `${location.origin}${location.pathname}?room=${roomCode}` : null;

  let game: Playable;
  if (onlineUrl) {
    // ?online=wss://host/path: a party on a server (or a room chosen in the launcher).
    const link: { current: SocketLink | null } = { current: null };
    const client = new PartyClient({ name, now: () => performance.now(), send: (raw) => link.current?.send(raw), ...(color !== undefined ? { color } : {}), isPublic });
    link.current = new SocketLink(onlineUrl, client);
    link.current.start();
    // The host's choice lands once the room says who the host is; anyone else's is dropped.
    if (startGame !== 'collapse') client.pickGame(startGame);
    game = new OnlineGame(client, (_f, read) => client.update(read), { roomCode, inviteLink, onLeave: leave });
    document.addEventListener('visibilitychange', () => client.setAway(document.hidden));
  } else if (sim !== null) {
    // ?sim=200: the same netcode against a room and computer players inside this page, with 200 ms ping.
    const lb = createLoopback({ name, rttMs: Math.max(0, Number(sim) || 100), bots: Number(query.get('bots') ?? 3), seed: freshSeed() });
    if (startGame !== 'collapse') lb.client.pickGame(startGame);
    game = new OnlineGame(lb.client, (f, read) => lb.step(f, read), { roomCode: null, inviteLink: null, botNames: () => lb.botNames, onLeave: leave });
    document.addEventListener('visibilitychange', () => lb.client.setAway(document.hidden));
  } else if (choice?.kind === 'solo') {
    // From the launcher: a hub of its own, then rounds against 3 computer players.
    game = new LocalGame(freshSeed, 3, startGame, true, leave, profile.color, name);
  } else if (record !== null) {
    // ?record=<game>: a round of computer players for filming (see `record.ts`).
    game = new LocalGame(freshSeed, 3, gameFromQuery(record), false, leave);
  } else {
    // ?bots=N: straight into a round (handy for testing).
    game = new LocalGame(freshSeed, Number(query.get('bots') ?? 0), startGame, false, leave);
  }
  ui.attach(game);

  // People met in the hub go to the friends list (once per name per visit; computer players do not count).
  const met = new Set<string>();
  setInterval(() => {
    if (game.screen !== 'hub') return;
    const fresh = game.hub().players.filter((p) => !p.mine && !p.bot && !met.has(p.name)).map((p) => ({ name: p.name, color: p.colorIndex }));
    for (const p of fresh) met.add(p.name);
    if (fresh.length) store.meet(fresh, Date.now());
  }, 2000);
  const keys = new Keyboard();
  keys.onRestart = () => {
    if (ui.screen === 'hub') game.ready();
    else if (ui.screen === 'results') game.again();
  };
  keys.onDigit = (i) => {
    if (game.screen === 'hub' && game.hub().canPick && GAMES[i]) game.pick(GAMES[i].id);
  };
  keys.onEscape = () => ui.toggleMenu();
  keys.attach(window);
  canvas.focus();

  const view = createView(engine, store.settings.quality);
  ui.project = view.project;
  const party = createPartyScene(engine, store.settings.quality);
  ui.party = party;
  // Test rooms (?sim, ?bots, ?record) are not part of anybody's history.
  const keeper = explicit && !onlineUrl ? null : new RoundKeeper(history, onlineUrl ? 'friends' : 'bots', () => Date.now());
  view.onGameEvent = (e, mine) => {
    if (e.t === 'shove') sfx.shove(mine);
    else if (e.t === 'dash') sfx.dash(mine);
    else if (e.t === 'pickup' || e.t === 'star') sfx.pickup(mine);
    else if (e.t === 'out') sfx.fall(mine);
    else if (e.t === 'bombNew' || e.t === 'bombPass') sfx.bombPass(mine);
    else if (e.t === 'boom') sfx.boom();
    else if (e.t === 'kick') sfx.kick(mine);
    else if (e.t === 'goal') sfx.goal((game.bodies.find((b) => b.mine)?.team ?? e.team) === e.team);
    else if (e.t === 'kickoff') sfx.whistle();
    else if (e.t === 'eventStart') sfx.eventStart(e.kind);
  };
  const recorder = record !== null ? new PreviewRecorder(canvas, gameFromQuery(record), 9, (t) => ui.toasts.show(t, 8000)) : null;
  const read = record !== null ? wanderInput(game) : () => keys.take();
  if (query.get('debug') === '1') (window as unknown as { __party: unknown }).__party = { game, keys, engine, view };

  // ?prof=1 records, per frame, the time between frames and the CPU time of each step (window.__prof).
  const prof = query.get('prof') === '1' ? { gap: [] as number[], update: [] as number[], view: [] as number[], hud: [] as number[], render: [] as number[] } : null;
  if (prof) (window as unknown as { __prof: unknown }).__prof = prof;
  // The bomb ticks in step with its blinking.
  let beat = 0;
  const tickBomb = (frameSec: number) => {
    if (game.bombLeft <= 0 || game.screen !== 'playing') return;
    beat += frameSec * blinkRate(game.bombLeft / TICK_HZ);
    if (beat < 1) return;
    beat = 0;
    sfx.bombTick(game.bodies.some((b) => b.mine && b.carry));
  };
  // Painting has no event of its own (it happens many times a second): this player's count going up is the sound.
  let painted = 0;
  const plopPaint = () => {
    if (game.game !== 'paint' || game.screen !== 'playing') return void (painted = 0);
    const mine = game.bodies.find((b) => b.mine)?.score ?? 0;
    if (mine > painted) sfx.paint(mine);
    painted = mine;
  };
  /** Which podium is up: one more for every round. */
  let podium = 0;
  let onPodium = false;
  const drawParty = (screen: 'hub' | 'results', frameSec: number) => {
    if (screen === 'results') party.podium(String(podium), game.results().rows, frameSec);
    else {
      const hub = game.hub();
      const seats = hub.players.filter((p) => !p.spectator).map((p) => ({ id: p.id, color: Math.max(0, p.colorIndex), ready: p.ready, away: p.away, mine: p.mine }));
      party.room(seats, hub.inviteLink !== null && seats.length < hub.maxPlayers, frameSec);
    }
    if ((screen === 'results') === onPodium) return;
    onPodium = !onPodium;
    if (onPodium) sfx.results(game.results().won);
    else podium++;
  };
  const timed = (step: 'update' | 'view' | 'hud' | 'render', run: () => void) => {
    if (!prof) return run();
    const t = performance.now();
    run();
    prof[step].push(performance.now() - t);
  };
  let last = performance.now();
  engine.runRenderLoop(() => {
    const now = performance.now();
    const frameSec = (now - last) / 1000;
    last = now;
    prof?.gap.push(frameSec * 1000);
    tickBomb(frameSec);
    plopPaint();
    timed('update', () => game.update(frameSec, read));
    // The arena while a round is on (and for a moment after it), else the room or the podium.
    const screen = game.screen === 'countdown' || game.screen === 'playing' ? game.screen : (ui.screen ?? game.screen);
    if (screen === 'hub' || screen === 'results') {
      game.takeEvents();
      timed('render', () => drawParty(screen, frameSec));
    } else {
      if (onPodium) {
        onPodium = false;
        podium++;
      }
      timed('view', () => view.render(game, frameSec));
      timed('render', () => view.scene.render());
    }
    if (keeper?.watch(game)) ui.resultNote = keeper.note;
    timed('hud', () => ui.update(engine.getFps()));
    recorder?.frame(game.screen === 'playing');
  });
  window.addEventListener('resize', () => engine.resize());
}

main().catch((e) => {
  // Show the failure instead of a blank page.
  console.error('[party] start failed', e);
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;inset:20px;z-index:999;color:#fff;background:#300;padding:16px;overflow:auto;white-space:pre-wrap';
  box.textContent = `Không khởi động được:\n${e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)}`;
  document.body.append(box);
});
