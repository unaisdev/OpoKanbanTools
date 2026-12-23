/**
 * One KanbanFlow tab at a time does the periodic refreshes (notifications,
 * relations, PR and Sentry statuses), so opening the board in several tabs
 * does not multiply the requests.
 *
 * The polling tab is the focused one; when no tab is focused, the last one
 * that was keeps the role while it stays visible and alive (a heartbeat in
 * `localStorage` every 10 s; after 30 s without one any visible tab takes
 * over). Hidden tabs never poll. Loading what a tab has never shown is not
 * a refresh, so every tab still does that on its own.
 */

const KEY = 'okt-polling-tab';
const HEARTBEAT_MS = 10_000;
const STALE_MS = 30_000;

type Lease = { id: string; at: number };

const TAB_ID = Math.random().toString(36).slice(2, 10);
const listeners = new Set<() => void>();
let started = false;
let wasPolling = false;

function readLease(): Lease | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Lease | null;
    return raw && typeof raw.id === 'string' && typeof raw.at === 'number' ? raw : null;
  } catch {
    return null;
  }
}

function writeLease(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ id: TAB_ID, at: Date.now() }));
  } catch {
    // No storage: every tab polls, as before.
  }
}

function releaseLease(): void {
  if (readLease()?.id !== TAB_ID) return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Expires on its own.
  }
}

function decide(): boolean {
  const lease = readLease();
  if (document.hidden) {
    // Hand the role over at once to a visible tab.
    if (lease?.id === TAB_ID) releaseLease();
    return false;
  }
  if (document.hasFocus()) {
    if (lease?.id !== TAB_ID || Date.now() - lease.at > HEARTBEAT_MS / 2) writeLease();
    return true;
  }
  if (!lease || Date.now() - lease.at > STALE_MS) {
    writeLease();
    return true;
  }
  return lease.id === TAB_ID;
}

/** Re-evaluates the role and tells the listeners when this tab gains it. */
function check(): boolean {
  const now = decide();
  const gained = now && !wasPolling;
  wasPolling = now;
  if (gained) listeners.forEach((listener) => listener());
  return now;
}

function start(): void {
  if (started) return;
  started = true;
  wasPolling = decide();
  window.setInterval(() => {
    const lease = readLease();
    if (lease?.id === TAB_ID && !document.hidden) writeLease();
    check();
  }, HEARTBEAT_MS);
  window.addEventListener('focus', () => void check());
  document.addEventListener('visibilitychange', () => void check());
  window.addEventListener('pagehide', releaseLease);
}

/** Whether this tab should do the periodic refreshes now. */
export function isPollingTab(): boolean {
  start();
  return check();
}

/** Calls `listener` whenever this tab becomes the polling tab (e.g. on focus). */
export function onPollingTab(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
