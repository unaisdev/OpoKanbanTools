import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './timeProgress.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const BAR_SELECTOR = ':scope > .okt-progress';

export type TimeProgressOptions = {
  /** Ratio (0–1) from which the bar turns amber. */
  warnAt: number;
};

type Progress = { spent: number; estimate: number };

/** `1h 28m` / `30m` / `1d 2h` → seconds, or null. */
export function parseDuration(text: string): number | null {
  const tokens = text.trim().match(/(\d+(?:[.,]\d+)?)\s*([dhms])/gi);
  if (!tokens) return null;
  const unit: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 };
  let total = 0;
  for (const token of tokens) {
    const m = /(\d+(?:[.,]\d+)?)\s*([dhms])/i.exec(token);
    if (!m?.[1] || !m[2]) continue;
    total += Number(m[1].replace(',', '.')) * (unit[m[2].toLowerCase()] ?? 0);
  }
  return total;
}

/** `2h 56m / 4h` → { spent, estimate } (only when there is an estimate). */
export function parseTaskTime(text: string): Progress | null {
  const [spentText, estimateText] = text.split('/');
  if (spentText === undefined || estimateText === undefined) return null;
  const spent = parseDuration(spentText) ?? 0;
  const estimate = parseDuration(estimateText);
  if (!estimate) return null;
  return { spent, estimate };
}

function formatHours(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Thin bar on the bottom edge of every card with an estimate showing time
 * spent vs estimate (KanbanFlow's `.task-time`, e.g. `2h 56m / 4h`).
 */
export function mountTimeProgress({ warnAt }: TimeProgressOptions): () => void {
  const removeStyle = mountStyle('time-progress-style', css);

  const decorate = (card: HTMLElement): void => {
    const timeEl = card.querySelector('.task-time');
    const progress = timeEl ? parseTaskTime(timeEl.textContent ?? '') : null;
    let bar = card.querySelector<HTMLElement>(BAR_SELECTOR);

    if (!progress) {
      if (bar) bar.remove();
      card.removeAttribute('data-okt-progress');
      return;
    }

    const ratio = progress.spent / progress.estimate;
    const state = ratio > 1 ? 'over' : ratio >= warnAt ? 'warn' : 'ok';
    const pct = Math.round(ratio * 100);
    const width = `${Math.min(100, ratio * 100).toFixed(1)}%`;
    const left = progress.estimate - progress.spent;
    const title =
      `${pct}% del estimado (${formatHours(progress.spent)} / ${formatHours(progress.estimate)})` +
      (left >= 0
        ? ` · quedan ${formatHours(left)}`
        : ` · excedido en ${formatHours(-left)}`);

    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'okt-progress';
      bar.setAttribute('data-okt', 'time-progress');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.appendChild(document.createElement('span'));
      card.appendChild(bar);
    }
    if (card.getAttribute('data-okt-progress') !== state) {
      card.setAttribute('data-okt-progress', state);
    }
    if (bar.dataset.state !== state) bar.dataset.state = state;
    if (bar.title !== title) bar.title = title;
    if (bar.getAttribute('aria-valuenow') !== String(pct)) {
      bar.setAttribute('aria-valuenow', String(pct));
      bar.setAttribute('aria-label', title);
    }
    const fill = bar.firstElementChild as HTMLElement;
    if (fill.style.width !== width) fill.style.width = width;
  };

  const onCards = (cards: HTMLElement[]) => cards.forEach(decorate);
  const unwatch = watchElements(CARD_SELECTOR, onCards);

  return () => {
    unwatch();
    removeStyle();
    document.querySelectorAll('.okt-progress').forEach((el) => el.remove());
    document
      .querySelectorAll('[data-okt-progress]')
      .forEach((el) => el.removeAttribute('data-okt-progress'));
  };
}
