/**
 * Sprint burndown maths, free of DOM access: sprint window from a repeating
 * anchor date, and remaining work at the end of each working day.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** `YYYY-MM-DD` → local midnight, or null. */
export function parseDay(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) || dayKey(date) !== key.trim() ? null : date;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export type SprintWindow = {
  /** First day (local midnight). */
  start: Date;
  /** Day after the last one (exclusive). */
  end: Date;
  /** Working days (Mon–Fri) of the sprint, `YYYY-MM-DD`. */
  days: string[];
};

/**
 * The sprint containing `now`, for sprints of `length` days repeating from
 * `anchor` (the first day of any sprint, past or future).
 */
export function sprintWindow(anchor: string, length: number, now: Date): SprintWindow | null {
  const first = parseDay(anchor);
  if (!first || !(length >= 1)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Round to whole days: DST changes make some days 23 or 25 hours long.
  const elapsed = Math.round((today.getTime() - first.getTime()) / DAY_MS);
  const start = addDays(first, Math.floor(elapsed / length) * length);
  const end = addDays(start, length);
  const days: string[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) {
    const weekday = d.getDay();
    if (weekday !== 0 && weekday !== 6) days.push(dayKey(d));
  }
  return days.length ? { start, end, days } : null;
}

export type SprintTask = {
  id: string;
  /** Hours (or 1 when counting tasks). 0 when it has no estimate. */
  value: number;
  /** Day the task was created; null = before anything we know of. */
  createdOn: string | null;
  /** Day it was finished; null = still open. */
  finishedOn: string | null;
  /** Counts in hours but has no estimate (open) — reported apart. */
  unestimated: boolean;
  /** Member user ids; empty = unassigned. */
  members: string[];
};

/** Id used for tasks without members. */
export const UNASSIGNED = '';

/**
 * The tasks of one person (`UNASSIGNED` for tasks without members). With
 * `split`, a shared task counts its value divided between its members.
 */
export function tasksOf(tasks: SprintTask[], person: string, split: boolean): SprintTask[] {
  const result: SprintTask[] = [];
  for (const t of tasks) {
    const owners = t.members.length ? t.members : [UNASSIGNED];
    if (!owners.includes(person)) continue;
    result.push(split && owners.length > 1 ? { ...t, value: t.value / owners.length } : t);
  }
  return result;
}

/** Everyone with at least one task, unassigned last. */
export function peopleOf(tasks: SprintTask[]): string[] {
  const ids = new Set<string>();
  for (const t of tasks) {
    if (!t.members.length) ids.add(UNASSIGNED);
    for (const id of t.members) ids.add(id);
  }
  return [...ids];
}

export type BurndownPoint = {
  /** `start` for the opening point, else the working day `YYYY-MM-DD`. */
  key: string;
  /** Remaining at the end of that day; null for days still to come. */
  remaining: number | null;
  ideal: number;
  /** Work finished / added that day (weekends roll into the next day). */
  finished: number;
  added: number;
};

export type Burndown = {
  points: BurndownPoint[];
  /** Remaining when the sprint started. */
  initial: number;
  /** Last point with data (today, or the last day of a finished sprint). */
  current: BurndownPoint;
  /** current.remaining − current.ideal (positive = behind). */
  gap: number;
  status: 'ok' | 'warn' | 'late';
  tasks: number;
  unestimated: number;
};

/** Remaining work at the end of each working day of the sprint. */
export function computeBurndown(
  tasks: SprintTask[],
  window: SprintWindow,
  todayKey: string,
): Burndown {
  const first = window.days[0]!;
  const n = window.days.length;
  const scope = tasks.filter((t) => !t.finishedOn || t.finishedOn >= first);

  const openAt = (t: SprintTask, endOf: string | null): boolean => {
    // `null`: the moment the sprint starts.
    if (endOf === null) {
      return (!t.createdOn || t.createdOn < first) && (!t.finishedOn || t.finishedOn >= first);
    }
    return (!t.createdOn || t.createdOn <= endOf) && !(t.finishedOn && t.finishedOn <= endOf);
  };
  const remainingAt = (endOf: string | null): number =>
    scope.reduce((sum, t) => (openAt(t, endOf) ? sum + t.value : sum), 0);

  const initial = remainingAt(null);
  const points: BurndownPoint[] = [
    { key: 'start', remaining: initial, ideal: initial, finished: 0, added: 0 },
  ];
  let previous: string | null = null;
  window.days.forEach((day, i) => {
    const inRange = (key: string | null) =>
      key !== null && key <= day && (previous === null ? key >= first : key > previous);
    points.push({
      key: day,
      remaining: day <= todayKey ? remainingAt(day) : null,
      ideal: initial * (1 - (i + 1) / n),
      finished: scope.reduce((s, t) => (inRange(t.finishedOn) ? s + t.value : s), 0),
      added: scope.reduce(
        (s, t) => (t.createdOn && t.createdOn >= first && inRange(t.createdOn) ? s + t.value : s),
        0,
      ),
    });
    previous = day;
  });

  const current = [...points].reverse().find((p) => p.remaining !== null) ?? points[0]!;
  const gap = (current.remaining ?? 0) - current.ideal;
  const base = Math.max(initial, 1);
  const status = gap <= base * 0.05 ? 'ok' : gap <= base * 0.2 ? 'warn' : 'late';
  return {
    points,
    initial,
    current,
    gap,
    status,
    tasks: scope.length,
    unestimated: scope.filter((t) => t.unestimated && !t.finishedOn).length,
  };
}
