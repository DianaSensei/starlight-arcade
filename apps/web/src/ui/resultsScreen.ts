import { gameInfo, type ResultRow } from '../games';
import type { Spot } from '../partyScene';
import type { Playable, ResultsState } from '../playable';
import type { AwardId } from '../roundLog';
import type { Projector } from '../scene/project';
import { clear, h, Keyed } from './dom';
import { face } from './face';
import { hintBar } from './hints';
import { icon, type IconName } from './icons';

const AWARD_ICON: Record<AwardId, IconName> = { ko: 'push', stars: 'star', bomb: 'bomb', goal: 'ball', wind: 'dash', target: 'fall', steady: 'shield' };

/** One line of the ranking. They come in from the bottom up. */
function row(r: ResultRow, k: number, total: number): HTMLElement {
  return h('div', { cls: `rank rs__row${r.mine ? ' rank--me' : ''}`, style: { animationDelay: `${(total - 1 - k) * 80 + 200}ms` } },
    h('span', { cls: 'rank__place num', text: String(r.place) }),
    face(r.color, r.team),
    h('b', { cls: 'rank__name', text: r.name }),
    h('span', { cls: 'soft grow', text: r.note }),
    h('b', { cls: 'num', text: r.value }),
    r.gained !== null ? h('b', { cls: 'num rs__gained', title: 'Điểm giải đấu của vòng này', text: `+${r.gained}` }) : null);
}

/** The cup so far, best first, and what comes next. */
function cupBlock(c: NonNullable<ResultsState['cup']>): HTMLElement {
  const best = c.standings[0]?.pts ?? 0;
  const winners = c.standings.filter((p) => p.pts === best).map((p) => p.name);
  return h('div', { cls: 'card rs__cup' },
    icon('cup'),
    h('div', { cls: 'grow' },
      h('b', { text: c.final ? `${winners.join(' và ')} vô địch giải đấu!` : `Giải đấu, vòng ${c.done}/${c.total}` }),
      h('div', { cls: 'rs__standings' }, ...c.standings.map((p) => h('span', { cls: p.me ? 'rs__mine' : '' }, face(p.color), h('span', { text: p.name }), h('b', { cls: 'num', text: String(p.pts) }))))),
    c.next ? h('span', { cls: 'tag' }, icon(gameInfo(c.next).icon), `Tiếp theo: ${gameInfo(c.next).name}`) : null);
}

/** The end of a round: the podium stands behind it (see `partyScene.ts`), and the page has the headline, the ranking, the titles and one way on. */
export class ResultsScreen {
  readonly el = h('div', { cls: 'screen results' });
  /** A line of its own under the headline ("Kỷ lục mới…"), or ''. */
  extra = '';
  private readonly keyed = new Keyed();
  private readonly panels = h('div', {});
  private readonly plates = h('div', { cls: 'plates' });
  private readonly at = { x: 0, y: 0 };
  private names: { id: string; el: HTMLElement }[] = [];

  constructor(private readonly game: () => Playable) {
    this.el.append(this.plates, this.panels);
  }

  /** Keeps the names over the people on the podium. */
  place(spots: readonly Spot[], project: Projector): void {
    for (const n of this.names) {
      const s = spots.find((q) => q.id === n.id);
      const shown = s ? '' : 'hidden';
      if (n.el.style.visibility !== shown) n.el.style.visibility = shown;
      if (!s) continue;
      project(s.x, s.top, s.z, this.at);
      n.el.style.transform = `translate3d(${this.at.x.toFixed(1)}px, ${this.at.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  render(s: ResultsState): void {
    if (!this.keyed.changed([s, this.extra])) return;
    const g = this.game();
    const def = gameInfo(s.game);
    this.names = s.rows.map((r) => ({ id: r.id, el: h('div', { cls: `plate${r.mine ? ' plate--me' : ''}`, text: r.name }) }));
    this.plates.replaceChildren(...this.names.map((n) => n.el));
    clear(this.panels);
    this.panels.append(
      h('header', { cls: 'rs__head' },
        h('span', { cls: 'tag rs__game' }, icon(def.icon), def.name),
        h('h1', { cls: 'big results__title', text: s.title }),
        s.subtitle ? h('p', { cls: 'rs__sub', text: s.subtitle }) : null,
        this.extra ? h('p', { cls: 'rs__best' }, icon('crown'), this.extra) : null),
      h('section', { cls: 'rs__side' },
        h('div', { cls: 'card rs__list' }, ...s.rows.map((r, k) => row(r, k, s.rows.length))),
        s.awards.length ? h('div', { cls: 'rs__awards' }, ...s.awards.map((a) => h('div', { cls: 'card award' }, icon(AWARD_ICON[a.id]), h('div', { cls: 'grow' }, h('div', { cls: 'soft', text: a.title }), h('b', { text: a.who.name }), h('div', { cls: 'soft', text: a.note })), face(a.who.color, a.who.team)))) : null,
        s.cup ? cupBlock(s.cup) : null),
      h('div', { cls: 'rs__actions' },
        s.canAgain ? h('button', { cls: 'btn btn--go btn--big', onclick: () => g.again() }, icon('play'), 'Chơi lại') : null,
        s.canAgain ? h('button', { cls: 'btn btn--big', text: 'Đổi game', onclick: () => g.toHub() }) : null,
        s.canContinue ? h('button', { cls: 'btn btn--go btn--big', text: s.cup?.next ? 'Vòng tiếp theo' : 'Về phòng chờ', onclick: () => g.toHub() }) : null),
      hintBar(s.canAgain ? [['← →', 'Chọn'], ['Enter', 'Xác nhận']] : [['Enter', 'Đi tiếp']]),
    );
    this.panels.querySelector<HTMLElement>('.btn--go')?.focus();
  }
}
