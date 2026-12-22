import { GAME_IDS, MAX_PLAYERS, type GameId, type RoundEvent } from '@starlight/party-sim';
import { TEAM_DOT, TEAM_NAME } from './palette';

/**
 * The games of the hub. Everything the screens say about a game lives here, so a new game is one new entry (plus its
 * rules in party-sim): the hub card, the in-game top bar and scoreboard, and the results table all read this.
 */

/** One player as the screens see them, whichever game is on. */
export interface PlayerView {
  id: string;
  name: string;
  alive: boolean;
  /** Stars held, tiles owned or goals scored; 0 in the survival games. */
  score: number;
  mine: boolean;
  /** Bean colour, 0..7. */
  color: number;
  /** Holding the bomb. */
  carry: boolean;
  /** 0 or 1 in a team game, else -1. */
  team: number;
}

/** The goal being celebrated: which side, by whom ('' for an own goal). */
export interface GoalView {
  team: number;
  name: string;
}

/** What a game's text is built from. Both the local game and the online one fill it in. */
export interface RoundView {
  phase: 'countdown' | 'playing' | 'over';
  players: PlayerView[];
  /** Seconds since the round started, when known. */
  roundSec: number | null;
  /** Seconds left, for a game with a clock. */
  timeLeftSec: number | null;
  /** Seconds until the bomb goes off, or null while there is none. */
  bombSec: number | null;
  /** Goals of the two teams, or null in the games without teams. */
  goals: readonly [number, number] | null;
  /** The goal that just fell, for a moment. */
  goal: GoalView | null;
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
  /** Show this bean colour next to the name, for games where colours on the floor are the score. */
  color?: number;
  /** Show the colour of this team instead. */
  team?: number;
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
  /** What this very player should know before the start, shown under the countdown instead of the blurb. */
  intro?(v: RoundView): string;
  /** The line at the bottom of the screen while playing. */
  hint: string;
  minPlayers: number;
  maxPlayers: number;
  /** Ranked by `score`: the bars of the results compare scores (otherwise places). */
  byScore?: boolean;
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
const clockTop = (v: RoundView): string => (v.timeLeftSec === null ? '' : `Còn ${Math.ceil(v.timeLeftSec)} s`);
/** "🔴 2 – 1 🔵" */
const scoreLine = (v: RoundView): string => (v.goals ? `${TEAM_DOT[0]} ${v.goals[0]} – ${v.goals[1]} ${TEAM_DOT[1]}` : '');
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
    byScore: true,
    top: clockTop,
    boardTitle: 'Số sao',
    board: (v) => [...v.players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, value: `★ ${p.score}`, mine: p.mine, out: false })),
    value: (_v, p) => `${p.score} sao`,
    banner: (v) => (v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : ''),
  },
  {
    id: 'bomb',
    name: 'Bom nóng',
    icon: '💣',
    cover: 'linear-gradient(135deg,#ff5a3c,#5b1a5e)',
    accent: '#ff4a2e',
    duration: '15–50 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Ai ôm bom lúc nổ là bị loại. Đẩy trúng người khác để truyền bom đi.',
    hint: 'Ôm bom thì đuổi và đẩy, không ôm thì chạy cho xa',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: (v) => `${v.bombSec === null ? 'Sắp có bom' : `Nổ sau ${Math.ceil(v.bombSec)} s`}  ·  Còn lại ${alive(v)}/${v.players.length}`,
    boardTitle: 'Còn đứng',
    board: (v) =>
      [...v.players]
        .sort((a, b) => Number(b.alive) - Number(a.alive))
        .map((p) => ({ name: p.name, value: !p.alive ? 'loại' : p.carry ? '💣' : 'còn', mine: p.mine, out: !p.alive })),
    value: survivalValue,
    banner: (v) => {
      const m = me(v);
      if (v.spectator || v.phase !== 'playing' || !m) return survivalBanner(v);
      if (!m.alive) return 'Bạn đã bị loại';
      return m.carry ? 'Bạn đang ôm bom!' : '';
    },
  },
  {
    id: 'soccer',
    name: 'Đá bóng đội',
    icon: '⚽',
    cover: 'linear-gradient(135deg,#7ee26b,#0f8f6a 60%,#0b5d6e)',
    accent: '#35c46a',
    duration: '40–90 giây',
    online: true,
    offline: true,
    tag: 'Đồng đội',
    blurb: 'Hai đội, một quả bóng. Đội nào vào 3 bàn trước, hoặc dẫn khi hết 90 giây, là thắng.',
    intro: (v) => {
      const m = me(v);
      if (!m || m.team < 0) return '';
      return m.team === 0 ? `Bạn ở đội ${TEAM_DOT[0]} ${TEAM_NAME[0]}: sút vào khung bên phải →` : `Bạn ở đội ${TEAM_DOT[1]} ${TEAM_NAME[1]}: ← sút vào khung bên trái`;
    },
    hint: 'Chạy vào bóng để dẫn, Space cạnh bóng để sút theo hướng đang bấm',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: (v) => `${scoreLine(v)}  ·  ${v.timeLeftSec === null || v.timeLeftSec > 0 ? clockTop(v) : 'Bàn thắng vàng!'}`,
    boardTitle: 'Hai đội',
    board: (v) => [...v.players].sort((a, b) => a.team - b.team || b.score - a.score).map((p) => ({ name: p.name, value: p.score > 0 ? `⚽ ${p.score}` : '', mine: p.mine, out: false, team: p.team })),
    value: (v, p) => `${TEAM_DOT[p.team] ?? ''} ${p.score} bàn`,
    banner: (v) => {
      if (v.goal) return `VÀO! ${v.goal.name ? `${v.goal.name} ghi bàn cho` : 'Phản lưới, bàn thắng cho'} đội ${TEAM_NAME[v.goal.team]}`;
      return v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : '';
    },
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
  {
    id: 'paint',
    name: 'Chiếm ô',
    icon: '🎨',
    cover: 'linear-gradient(135deg,#ff5fa8,#7a4dff 55%,#28c7ff)',
    accent: '#d84dff',
    duration: '60 giây',
    online: true,
    offline: true,
    tag: 'Tính điểm',
    blurb: 'Chạy qua ô nào, ô đó thành màu của bạn. Hết 60 giây, ai nhiều ô nhất thắng.',
    hint: 'Giành ô của người khác. Rơi là mất nửa số ô',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    byScore: true,
    top: clockTop,
    boardTitle: 'Số ô',
    board: (v) => [...v.players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, value: String(p.score), mine: p.mine, out: false, color: p.color })),
    value: (_v, p) => `${p.score} ô`,
    banner: (v) => (v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : ''),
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
      const ratio = def.byScore ? p.score / most : v.players.length <= 1 ? 1 : 1 - (pl.place - 1) / v.players.length;
      return { place: pl.place, name: p.name, value: def.value(v, p), mine: p.mine, color: p.color, ratio: Math.max(0.06, Math.min(1, ratio)) };
    });
}

/** The big line of the results: win, place, or a plain end for someone watching or playing alone. */
export function resultTitle(v: RoundView): { title: string; subtitle: string } {
  const m = me(v);
  const place = v.placements.find((p) => p.id === m?.id)?.place ?? null;
  if (!m || v.spectator) return { title: 'Kết quả', subtitle: '' };
  if (v.players.length === 1) return { title: 'Hết vòng', subtitle: scoreLine(v) };
  if (v.goals && m.team >= 0) {
    const [own, other] = m.team === 0 ? v.goals : [v.goals[1], v.goals[0]];
    return { title: own > other ? 'Đội bạn thắng!' : own < other ? 'Đội bạn thua' : 'Hoà', subtitle: scoreLine(v) };
  }
  if (place === 1) return { title: 'Bạn thắng!', subtitle: '' };
  return { title: `Hạng ${place ?? '?'}/${v.players.length}`, subtitle: '' };
}

/** Remembers the last goal for the time it is celebrated, from the events as they pass by. */
export class GoalMemory {
  private at = -Infinity;
  private last: { team: number; id: string } | null = null;

  /** `now`: seconds into the round. */
  note(events: readonly RoundEvent[], now: number): void {
    for (const e of events) {
      if (e.t !== 'goal') continue;
      this.last = { team: e.team, id: e.id };
      this.at = now;
    }
  }

  /** The goal to show at `now`, or null. */
  view(now: number, nameOf: (id: string) => string): GoalView | null {
    if (!this.last || now < this.at || now - this.at > 1.6) return null;
    return { team: this.last.team, name: this.last.id ? nameOf(this.last.id) : '' };
  }
}

export { sec as formatSeconds };
