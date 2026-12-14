import type { Burndown, BurndownPoint } from './burndown';

const SVG_NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function html<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

const WEEKDAYS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function dateOf(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

/** `L 7` — short axis label for a working day. */
export function shortDay(key: string): string {
  if (key === 'start') return 'Inicio';
  const date = dateOf(key);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()}`;
}

/** `lunes 7 dic` — tooltip / table label. */
export function longDay(key: string): string {
  if (key === 'start') return 'Inicio del sprint';
  const date = dateOf(key);
  const weekday = date.toLocaleDateString('es-ES', { weekday: 'long' });
  return `${weekday} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Rounded tick step (1, 2, 5 × 10ⁿ) for about `count` ticks up to `max`. */
function niceStep(max: number, count: number): number {
  const raw = Math.max(max, 1) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / pow;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * pow;
}

/** Tiny remaining-vs-ideal line for the header chip. */
export function sparkline(burndown: Burndown, width = 64, height = 20): SVGSVGElement {
  const root = svg('svg', {
    class: 'okt-burn__spark',
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'aria-hidden': 'true',
  });
  const { points, initial } = burndown;
  const max = Math.max(initial, ...points.map((p) => p.remaining ?? 0), 1);
  const x = (i: number) => 1 + (i * (width - 2)) / (points.length - 1);
  const y = (v: number) => 2 + (1 - v / max) * (height - 4);
  root.append(
    svg('line', {
      class: 'okt-burn__ideal',
      x1: x(0),
      y1: y(initial),
      x2: x(points.length - 1),
      y2: y(0),
    }),
  );
  const real = points
    .map((p, i) => (p.remaining === null ? null : `${x(i).toFixed(1)},${y(p.remaining).toFixed(1)}`))
    .filter(Boolean);
  if (real.length) {
    root.append(svg('polyline', { class: 'okt-burn__real', points: real.join(' ') }));
    const last = burndown.points.indexOf(burndown.current);
    root.append(
      svg('circle', {
        class: 'okt-burn__dot',
        cx: x(last),
        cy: y(burndown.current.remaining ?? 0),
        r: 2.25,
      }),
    );
  }
  return root;
}

export type ChartOptions = {
  format: (value: number) => string;
  width?: number;
  height?: number;
};

/**
 * Full burndown: remaining (accent line) against the ideal straight line,
 * hairline grid, day axis, direct labels and a crosshair tooltip.
 */
export function burndownChart(burndown: Burndown, options: ChartOptions): HTMLElement {
  const { format } = options;
  const width = options.width ?? 520;
  const height = options.height ?? 210;
  const pad = { top: 12, right: 46, bottom: 26, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const { points, initial } = burndown;

  const peak = Math.max(initial, ...points.map((p) => p.remaining ?? 0), 1);
  const step = niceStep(peak, 4);
  const max = Math.ceil(peak / step) * step;
  const x = (i: number) => pad.left + (i * plotW) / (points.length - 1);
  const y = (v: number) => pad.top + (1 - v / max) * plotH;

  const wrap = html('div', 'okt-burn__chart');
  const root = svg('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': `Burndown: quedan ${format(burndown.current.remaining ?? 0)} de ${format(initial)}`,
  });

  // Grid + value axis.
  for (let v = 0; v <= max + 1e-9; v += step) {
    root.append(
      svg('line', { class: 'okt-burn__grid', x1: pad.left, x2: width - pad.right, y1: y(v), y2: y(v) }),
    );
    const label = svg('text', { class: 'okt-burn__axis', x: pad.left - 6, y: y(v) + 3.5, 'text-anchor': 'end' });
    label.textContent = format(v);
    root.append(label);
  }

  // Day axis: every label when they fit, otherwise every other one.
  const every = plotW / (points.length - 1) < 26 ? 2 : 1;
  points.forEach((p, i) => {
    if (i % every && i !== points.length - 1) return;
    const label = svg('text', {
      class: 'okt-burn__axis',
      x: x(i),
      y: height - 8,
      'text-anchor': i === 0 ? 'start' : 'middle',
    });
    label.textContent = shortDay(p.key);
    root.append(label);
  });

  // Ideal line.
  const idealEnd = points.length - 1;
  root.append(
    svg('line', { class: 'okt-burn__ideal', x1: x(0), y1: y(initial), x2: x(idealEnd), y2: y(0) }),
  );

  // Remaining line + markers.
  const real = points
    .map((p, i) => (p.remaining === null ? null : ([x(i), y(p.remaining)] as const)))
    .filter((pt): pt is readonly [number, number] => pt !== null);
  if (real.length > 1) {
    root.append(
      svg('polyline', {
        class: 'okt-burn__real',
        points: real.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' '),
      }),
    );
  }
  const lastIndex = points.indexOf(burndown.current);
  const last = real[real.length - 1];
  if (last) {
    root.append(svg('circle', { class: 'okt-burn__dot', cx: last[0], cy: last[1], r: 4 }));
  }

  // Direct labels (one series + one reference line: no legend).
  const realLabel = svg('text', {
    class: 'okt-burn__label',
    x: (last?.[0] ?? x(0)) + 8,
    y: (last?.[1] ?? y(initial)) + 4,
  });
  realLabel.textContent = 'Real';
  const idealLabel = svg('text', { class: 'okt-burn__label okt-burn__label--ideal', x: x(idealEnd) + 6, y: y(0) + 4 });
  idealLabel.textContent = 'Ideal';
  // Avoid the two labels overlapping when the sprint is on its last day.
  if (lastIndex !== idealEnd || Math.abs((last?.[1] ?? 0) - y(0)) > 12) root.append(realLabel);
  root.append(idealLabel);

  // Crosshair + tooltip.
  const cross = svg('line', { class: 'okt-burn__cross', y1: pad.top, y2: pad.top + plotH, x1: 0, x2: 0 });
  cross.style.display = 'none';
  const hover = svg('circle', { class: 'okt-burn__dot', r: 4 });
  hover.style.display = 'none';
  const hit = svg('rect', {
    class: 'okt-burn__hit',
    x: pad.left - 10,
    y: 0,
    width: plotW + 20,
    height,
  });
  root.append(cross, hover, hit);

  const tip = html('div', 'okt-burn__tip');
  tip.hidden = true;
  wrap.append(root, tip);

  const row = (value: string, label: string, key?: 'real' | 'ideal'): HTMLElement => {
    const line = html('div', 'okt-burn__tipRow');
    if (key) line.append(html('span', `okt-burn__key okt-burn__key--${key}`));
    line.append(html('strong', '', value), html('span', '', label));
    return line;
  };

  const show = (i: number): void => {
    const p: BurndownPoint = points[i]!;
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    cross.style.display = '';
    if (p.remaining !== null) {
      hover.setAttribute('cx', String(x(i)));
      hover.setAttribute('cy', String(y(p.remaining)));
      hover.style.display = '';
    } else {
      hover.style.display = 'none';
    }
    const rows: HTMLElement[] = [html('div', 'okt-burn__tipTitle', longDay(p.key))];
    rows.push(row(p.remaining === null ? '—' : format(p.remaining), 'pendiente', 'real'));
    rows.push(row(format(p.ideal), 'ideal', 'ideal'));
    if (p.finished) rows.push(row(format(p.finished), 'terminado'));
    if (p.added) rows.push(row(`+${format(p.added)}`, 'añadido'));
    tip.replaceChildren(...rows);
    tip.hidden = false;
    const left = x(i) + 12;
    tip.style.left = `${left + 150 > width ? x(i) - 12 - tip.offsetWidth : left}px`;
    tip.style.top = `${pad.top}px`;
  };
  const hide = (): void => {
    cross.style.display = 'none';
    hover.style.display = 'none';
    tip.hidden = true;
  };

  hit.addEventListener('pointermove', (e) => {
    const box = root.getBoundingClientRect();
    const px = ((e.clientX - box.left) * width) / box.width;
    const i = Math.round(((px - pad.left) / plotW) * (points.length - 1));
    show(Math.min(points.length - 1, Math.max(0, i)));
  });
  hit.addEventListener('pointerleave', hide);

  return wrap;
}

/** Same data as a table (accessible alternative to the chart). */
export function burndownTable(burndown: Burndown, format: (value: number) => string): HTMLElement {
  const table = html('table', 'okt-burn__table');
  const head = document.createElement('tr');
  for (const title of ['Día', 'Pendiente', 'Ideal', 'Terminado', 'Añadido']) {
    head.append(html('th', '', title));
  }
  table.append(head);
  for (const p of burndown.points) {
    const tr = document.createElement('tr');
    if (p === burndown.current) tr.className = 'okt-burn__row--current';
    tr.append(
      html('td', '', longDay(p.key)),
      html('td', '', p.remaining === null ? '—' : format(p.remaining)),
      html('td', '', format(p.ideal)),
      html('td', '', p.finished ? format(p.finished) : ''),
      html('td', '', p.added ? `+${format(p.added)}` : ''),
    );
    table.append(tr);
  }
  return table;
}
