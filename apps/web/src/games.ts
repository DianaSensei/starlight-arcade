import { GAME_IDS, MAX_PLAYERS, type GameId } from '@starlight/party-sim';

/**
 * The games of the hub. Everything the screens say about a game lives here, so a new game is one new entry (plus its
 * rules in party-sim): the hub card, the in-game top bar and scoreboard, and the results table all read this.
 */

/** One player as the screens see them, whichever game is on. */
export interface PlayerView {
  id: string;
  name: string;
  alive: boolean;
  /** Stars held (the star game); 0 elsewhere. */
  score: number;
  mine: boolean;
  /** Bean colour, 0..7. */
  color: number;
}

/** What a game's text is built from. Both the local game and the online one fill it in. */
export interface RoundView {
  phase: 'countdown' | 'playing' | 'over';
  players: PlayerView[];
  /** Seconds since the round started, when known. */
  roundSec: number | null;
  /** Seconds left, for a game with a clock. */
  timeLeftSec: number | null;
  placements: { id: string; place: number }[];
  /** Watching, not playing. */
  spectator: boolean;
}

export interface BoardRow {
  name: string;
  value: string;
  mine: boolean;
  /** Greyed out (fell, for the games where that ends your round). */
  out: boolean;
}

export interface GameDef {
  id: GameId;
  name: string;
  /** One emoji on the hub card and the top bar. */
  icon: string;
  /** CSS gradient for the cover art in the launcher. */
  cover: string;
  /** The colour the launcher glows while this game is in focus. */
  accent: string;
  /** How long one round takes, for the card (measured with computer players). */
  duration: string;
  /** Can be played in a room with others / alone against computer players. */
  online: boolean;
  offline: boolean;
  /** A short label such as "Sinh tồn" or "Tính điểm". */
  tag: string;
  blurb: string;
  /** The line at the bottom of the screen while playing. */
  hint: string;
  minPlayers: number;
  maxPlayers: number;
  /** Text in the top bar while the round runs. */
  top(v: RoundView): string;
  boardTitle: string;
  board(v: RoundView): BoardRow[];
  /** The last column of the results table. */
  value(v: RoundView, p: PlayerView): string;
  /** A short line over the screen for this player (fell, watching), or ''. */
  banner(v: RoundView): string;
}

const sec = (s: number): string => s.toFixed(1).replace('.', ',');

const alive = (v: RoundView): number => v.players.filter((p) => p.alive).length;
const me = (v: RoundView): PlayerView | undefined => v.players.find((p) => p.mine);

/** Survival games: still standing or not. */
function standingBoard(v: RoundView): BoardRow[] {
  return [...v.players]
    .sort((a, b) => Number(b.alive) - Number(a.alive))
    .map((p) => ({ name: p.name, value: p.alive ? 'còn' : 'rơi', mine: p.mine, out: !p.alive }));
}

const survivalTop = (v: RoundView): string => `Còn lại ${alive(v)}/${v.players.length}${v.roundSec === null ? '' : `  ·  ${sec(v.roundSec)} s`}`;
const survivalValue = (v: RoundView, p: PlayerView): string => {
  // Alone there is nobody to be put out by: show how long the round lasted instead of calling the player out.
  if (v.players.length === 1) return v.roundSec === null ? '' : `${sec(v.roundSec)} s`;
  return p.alive ? 'Trụ đến cuối' : 'Bị loại';
};
const survivalBanner = (v: RoundView): string => {
  if (v.spectator) return 'Bạn đang xem, vòng sau sẽ được chơi';
  const m = me(v);
  return v.phase === 'playing' && m && !m.alive ? 'Bạn đã rơi' : '';
};

export const GAMES: readonly GameDef[] = [
  {
    id: 'collapse',
    name: 'Sàn sụp',
    icon: '🧱',
    cover: 'linear-gradient(135deg,#ff9a5a,#d6455d)',
    accent: '#ff6a4d',
    duration: '45–70 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Đứng lâu một ô là ô đó sụp. Người cuối cùng còn đứng là thắng.',
    hint: 'Chạy liên tục, đẩy người khác ra mép',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: survivalTop,
    boardTitle: 'Còn đứng',
    board: standingBoard,
    value: survivalValue,
    banner: survivalBanner,
  },
  {
    id: 'stars',
    name: 'Tranh sao',
    icon: '⭐',
    cover: 'linear-gradient(135deg,#ffd34d,#ff8e3c)',
    accent: '#ffb020',
    duration: '60 giây',
    online: true,
    offline: true,
    tag: 'Tính điểm',
    blurb: 'Nhặt nhiều sao nhất trong 60 giây. Rơi khỏi sàn mất nửa số sao.',
    hint: 'Nhặt sao, đẩy người cầm nhiều sao ra mép',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: (v) => (v.timeLeftSec === null ? '' : `Còn ${Math.ceil(v.timeLeftSec)} s`),
    boardTitle: 'Số sao',
    board: (v) => [...v.players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, value: `★ ${p.score}`, mine: p.mine, out: false })),
    value: (_v, p) => `${p.score} sao`,
    banner: (v) => (v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : ''),
  },
  {
    id: 'sweep',
    name: 'Thanh quét',
    icon: '🌀',
    cover: 'linear-gradient(135deg,#5ac8ff,#6c4be0)',
    accent: '#6c7bff',
    duration: '50–90 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Hai thanh quay ngày càng nhanh hất bạn đi, sàn sụp dần từ mép. Trụ lâu nhất thắng.',
    hint: 'Chạy trước thanh quét hoặc đứng ở giữa',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: survivalTop,
    boardTitle: 'Còn đứng',
    board: standingBoard,
    value: survivalValue,
    banner: survivalBanner,
  },
];

// A registry entry for every game the simulation knows, or the hub would have a card with nothing behind it.
for (const id of GAME_IDS) if (!GAMES.some((g) => g.id === id)) throw new Error(`game "${id}" has no hub entry`);

export const gameInfo = (id: GameId): GameDef => GAMES.find((g) => g.id === id) ?? GAMES[0];

/** Whatever is in the address (?game=stars), or the first game. */
export const gameFromQuery = (raw: string | null): GameId => ((GAME_IDS as readonly string[]).includes(raw ?? '') ? (raw as GameId) : 'collapse');

export interface ResultRow {
  place: number;
  name: string;
  value: string;
  mine: boolean;
  /** Bean colour, 0..7. */
  color: number;
  /** 0..1, how full the bar of this row is (stars held against the most; else how far from last place). */
  ratio: number;
}

/** The results table, best place first. */
export function resultRows(def: GameDef, v: RoundView): ResultRow[] {
  const byId = new Map(v.players.map((p) => [p.id, p]));
  return v.placements
    .map((pl) => ({ pl, p: byId.get(pl.id) }))
    .filter((x): x is { pl: { id: string; place: number }; p: PlayerView } => !!x.p)
    .map(({ pl, p }) => {
      const most = Math.max(1, ...v.players.map((q) => q.score));
      const ratio = def.id === 'stars' ? p.score / most : v.players.length <= 1 ? 1 : 1 - (pl.place - 1) / v.players.length;
      return { place: pl.place, name: p.name, value: def.value(v, p), mine: p.mine, color: p.color, ratio: Math.max(0.06, Math.min(1, ratio)) };
    });
}

/** The big line of the results: win, place, or a plain end for someone watching or playing alone. */
export function resultTitle(v: RoundView): { title: string; subtitle: string } {
  const m = me(v);
  const place = v.placements.find((p) => p.id === m?.id)?.place ?? null;
  if (!m || v.spectator) return { title: 'Kết quả', subtitle: '' };
  if (v.players.length === 1) return { title: 'Hết vòng', subtitle: '' };
  if (place === 1) return { title: 'Bạn thắng!', subtitle: '' };
  return { title: `Hạng ${place ?? '?'}/${v.players.length}`, subtitle: '' };
}

export { sec as formatSeconds };
