import type { GameDef, RoundView } from './games';
import { resultRows, resultTitle } from './games';
import { TEAM_NAME } from './palette';
import type { FeedLine, ResultsState, Who } from './playable';
import { awardsOf, type FeedItem, type RoundLog } from './roundLog';

/** What both kinds of game (local and online) show of a round, built from the same view and log. */

function whoOf(v: RoundView, id: string): Who | null {
  const p = v.players.find((q) => q.id === id);
  return p ? { name: p.name, color: p.color, team: p.team, mine: p.mine } : null;
}

function noteOf(i: FeedItem, unit: string): string {
  if (i.kind === 'ko' || i.kind === 'fall') return i.lost > 0 ? `rơi, mất ${i.lost} ${unit}` : 'rơi';
  if (i.kind === 'boom') return 'nổ, bị loại';
  if (i.kind === 'goal') return i.a ? `ghi bàn cho đội ${TEAM_NAME[i.team]}` : `Phản lưới, đội ${TEAM_NAME[i.team]} có bàn`;
  return '';
}

export function feedLines(def: GameDef, log: RoundLog, v: RoundView): FeedLine[] {
  const unit = def.unit ?? 'điểm';
  return log.feed(v.roundSec ?? 0).map((i) => ({ key: i.key, kind: i.kind, a: whoOf(v, i.a), b: whoOf(v, i.b), note: noteOf(i, unit) }));
}

/** The parts of the results that do not depend on where the round was played. */
export function resultsOf(def: GameDef, v: RoundView, log: RoundLog): Pick<ResultsState, 'game' | 'title' | 'subtitle' | 'won' | 'rows' | 'awards' | 'mine' | 'seconds'> {
  const t = resultTitle(v, def);
  const me = v.players.find((p) => p.mine);
  return {
    game: def.id,
    title: t.title,
    subtitle: t.subtitle,
    won: t.won,
    rows: resultRows(def, v, log),
    awards: awardsOf(log, v.players.map((p) => p.id)).flatMap((a) => {
      const who = whoOf(v, a.player);
      return who ? [{ id: a.id, title: a.title, note: a.note, who }] : [];
    }),
    mine: me && log.complete ? { kos: log.tally(me.id).kos, falls: log.tally(me.id).falls } : null,
    seconds: log.seconds,
  };
}
