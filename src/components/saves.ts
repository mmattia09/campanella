/**
 * The browser's side of background saving (see src/lib/writes.ts): the save
 * batches still on their way to Google, and the drafts of the forms that
 * started them, kept until Google has the change so a failed save can bring
 * the form back as it was. sessionStorage, so a reload keeps them.
 */

/** `entry`: the form's history entry (Navigation API), to go back to it. */
export type Save = { batch: string; returnTo: string; entry?: string; at: number };

type NavEntry = { key: string; index: number };
type Nav = { currentEntry: NavEntry | null; entries(): NavEntry[]; traverseTo(key: string): unknown };

/** The Navigation API, where the browser has it. */
function navigation(): Nav | undefined {
  return (window as unknown as { navigation?: Nav }).navigation;
}

/** The current history entry, for `goBackTo`. */
export function currentEntry(): string | undefined {
  return navigation()?.currentEntry?.key;
}

/**
 * Open the form of a save again. If the form went on to another page, go back
 * to its own history entry, so the history (and the drawer, which counts its
 * pages) reads as before; if the drawer closed back past it, open it anew.
 */
export function goBackTo(save: Save, push: (href: string) => void) {
  const nav = navigation();
  const target = save.entry ? nav?.entries().find((e) => e.key === save.entry) : undefined;
  const current = nav?.currentEntry;
  if (nav && target && current && target.index < current.index) nav.traverseTo(target.key);
  else push(save.returnTo);
}

const SAVES = "campanella:saves";
const DRAFT = "campanella:draft:";
/** Past this, a save or draft nobody heard back about is forgotten. */
const MAX_AGE = 30 * 60_000;
export const SAVES_EVENT = "campanella:saves";
/** An action's answer refreshed the page with this events version (detail). */
export const SEEN_EVENT = "campanella:seen";

function read<T>(key: string): T | null {
  try {
    const v = sessionStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled: saving still works, only the draft is lost.
  }
}

/** A page's address, spelled one way whatever the source (spaces, accents…). */
export function pageKey(path: string, search: string): string {
  const q = new URLSearchParams(search).toString();
  return path + (q ? `?${q}` : "");
}

/** The current page, as a form's address. */
export function here(): string {
  return pageKey(location.pathname, location.search);
}

export function pendingSaves(): Save[] {
  const now = Date.now();
  return (read<Save[]>(SAVES) ?? []).filter((s) => now - s.at < MAX_AGE);
}

/** Follow a batch the server queued; `returnTo` (and `entry`) the page that started it. */
export function trackSave(batch: string, returnTo: string, entry: string | undefined, draft?: unknown) {
  write(SAVES, [...pendingSaves(), { batch, returnTo, entry, at: Date.now() }]);
  if (draft !== undefined) write(DRAFT + returnTo, { data: draft, at: Date.now(), failed: null });
  window.dispatchEvent(new Event(SAVES_EVENT));
}

/**
 * A batch is settled: saved (its draft is dropped) or failed (its draft is
 * marked for the form to restore). Returns whether a draft was waiting.
 */
export function settleSave(save: Save, failed: string | null): boolean {
  write(
    SAVES,
    pendingSaves().filter((s) => s.batch !== save.batch),
  );
  const draft = read<{ data: unknown; at: number; failed: string | null }>(DRAFT + save.returnTo);
  if (!draft) return false;
  write(DRAFT + save.returnTo, failed ? { ...draft, failed } : null);
  return !!failed;
}

/** For a form: its draft from a save that failed, with why. */
export function peekFailedDraft<T>(url: string = here()): { data: T; message: string } | null {
  const draft = read<{ data: T; at: number; failed: string | null }>(DRAFT + url);
  if (!draft?.failed || Date.now() - draft.at > MAX_AGE) return null;
  return { data: draft.data, message: draft.failed };
}

export function dropDraft(url: string = here()) {
  write(DRAFT + url, null);
}
