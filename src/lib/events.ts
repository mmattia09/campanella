import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import type { calendar_v3 } from "@googleapis/calendar";
import { getCalendar, getColors } from "./config";
import { GoogleError, googleStatus, NotFoundError, SetupError, withGoogle } from "./google";
import { parseDescription, updateDescription, userTextPlain, buildDescription, type Meta } from "./meta";
import { addDays, APP_TZ, diffDays, fromRome, localDateTime, todayRome, toRome, type DateStr, type TimeStr } from "./time";
import { classify, cleanTitle, type CalEvent } from "./event-model";
import { queueWrite, takeResync, writesInBackground, writesPending } from "./writes";

export type { CalEvent } from "./event-model";

function calendarId(): string {
  const c = getCalendar();
  if (!c) throw new SetupError("Scegli prima il calendario della scuola.");
  return c.id;
}

/**
 * The parts of an event `normalize` reads: asking Google for only these keeps
 * its answers small (attendees, reminders, creator… are never shown).
 */
const EVENT_FIELDS = "id,status,summary,description,location,colorId,start,end,recurringEventId,htmlLink";
const LIST_FIELDS = `nextPageToken,items(${EVENT_FIELDS})`;

export function normalize(ev: calendar_v3.Schema$Event): CalEvent | null {
  if (!ev.id || ev.status === "cancelled") return null;
  const parsed = parseDescription(ev.description);
  const allDay = !!ev.start?.date;
  let date: DateStr;
  let endDate: DateStr;
  let startMin = 0;
  let endMin = 24 * 60;
  let start: TimeStr | null = null;
  let end: TimeStr | null = null;
  if (allDay) {
    date = ev.start!.date!;
    endDate = ev.end?.date ? addDays(ev.end.date, -1) : date;
    if (endDate < date) endDate = date;
  } else {
    if (!ev.start?.dateTime || !ev.end?.dateTime) return null;
    const s = toRome(ev.start.dateTime);
    const e = toRome(ev.end.dateTime);
    date = s.date;
    endDate = e.date;
    start = s.time;
    end = e.time;
    startMin = s.minutes;
    endMin = e.date === s.date ? e.minutes : 24 * 60;
    if (e.date !== s.date && e.minutes === 0) endDate = addDays(e.date, -1);
  }
  const base = {
    id: ev.id,
    title: ev.summary?.trim() || "(senza titolo)",
    colorId: ev.colorId ?? null,
    allDay,
    date,
    endDate,
    start,
    end,
    startMin,
    endMin,
    startISO: ev.start?.dateTime ?? fromRome(date).toISOString(),
    endISO: ev.end?.dateTime ?? fromRome(addDays(endDate, 1)).toISOString(),
    text: userTextPlain(parsed.text),
    meta: parsed.meta,
    broken: parsed.broken,
    recurring: !!ev.recurringEventId,
    location: ev.location ?? null,
    htmlLink: ev.htmlLink ?? null,
  };
  return { ...base, title: cleanTitle(base.title) || base.title, kind: classify(base) };
}

async function listRaw(from: DateStr, to: DateStr): Promise<CalEvent[]> {
  return (await listItems(from, to)).map(normalize).filter((e): e is CalEvent => !!e);
}

/**
 * Raw events touching [from, to). With `since`, only those changed after it,
 * deleted ones included (as "cancelled").
 */
async function listItems(from: DateStr, to: DateStr, since?: string): Promise<calendar_v3.Schema$Event[]> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const out: calendar_v3.Schema$Event[] = [];
    let pageToken: string | undefined;
    do {
      const res = await api.events.list({
        calendarId: id,
        timeMin: fromRome(from).toISOString(),
        timeMax: fromRome(to).toISOString(),
        singleEvents: true,
        ...(since ? { updatedMin: since, showDeleted: true } : { orderBy: "startTime" }),
        maxResults: 2500,
        timeZone: APP_TZ,
        fields: LIST_FIELDS,
        pageToken,
      });
      out.push(...(res.data.items ?? []));
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return out;
  });
}

/* ------------------------------------------------------------------ cache
 *
 * Pages read events from an in-memory snapshot of a wide window around today,
 * so moving between pages doesn't wait for Google. `syncEvents` refreshes the
 * snapshot (the client calls it after each navigation and from "Aggiorna");
 * the app's own changes are applied to it as they are made, before Google has
 * them (see writes.ts). `version` goes up whenever the snapshot changes, so a
 * client can tell its pages are stale.
 */

const WINDOW = { back: 62, ahead: 190 };
/** A sync sooner than this after the last one is skipped unless forced. */
const SYNC_INTERVAL = 20_000;
/**
 * Between full reads of the window, a sync asks Google only for what changed
 * since the last one: usually nothing, so an answer of a few bytes. A full
 * read still happens this often, on a new day (the window moves) and from
 * "Aggiorna", in case a change slips past (a whole recurring series edited).
 */
const FULL_SYNC_INTERVAL = 15 * 60_000;
/** Overlap between incremental syncs, for clocks that disagree a little. */
const CLOCK_SLACK = 60_000;

type Raw = calendar_v3.Schema$Event;

type Snapshot = {
  calendarId: string;
  from: DateStr;
  to: DateStr;
  /** Google's events as last read or written, by id… */
  raw: Map<string, Raw>;
  /** …and as the app uses them, sorted by start. */
  events: CalEvent[];
  syncedAt: number;
  /** When the last full read started. */
  fullAt: number;
  /** Ask for changes since this (ISO), next time. */
  cursor: string;
};

declare global {
  var __campanellaEvents: Snapshot | undefined;
  var __campanellaSync: Promise<boolean> | undefined;
  var __campanellaEventsVersion: number | undefined;
  var __campanellaEventsEdits: number | undefined;
}

const byStart = (a: CalEvent, b: CalEvent) => a.startISO.localeCompare(b.startISO) || a.id.localeCompare(b.id);

/**
 * The snapshot, while it belongs to the chosen calendar and Google is still
 * connected: with the account disconnected or revoked, pages must say so
 * rather than keep showing the last copy.
 */
function snapshot(): Snapshot | undefined {
  const s = globalThis.__campanellaEvents;
  return s && s.calendarId === getCalendar()?.id && googleStatus() === "ok" ? s : undefined;
}

/** Forget the snapshot, e.g. when Google is disconnected. */
export function forgetEvents() {
  globalThis.__campanellaEvents = undefined;
  bump();
}

function bump() {
  globalThis.__campanellaEventsVersion = (globalThis.__campanellaEventsVersion ?? 0) + 1;
}

export function eventsVersion(): number {
  return globalThis.__campanellaEventsVersion ?? 0;
}

const inWindow = (s: Snapshot, ev: CalEvent) => ev.date < s.to && ev.endDate >= s.from;

/**
 * Bring the snapshot up to date with Google: only the changes since the last
 * sync, or the whole window when `force`d or due (see FULL_SYNC_INTERVAL).
 * Returns whether anything changed. Concurrent calls share one request.
 * Skipped while the app's own writes wait to reach Google: until they do,
 * Google's copy is the older one.
 */
export async function syncEvents(force = false): Promise<boolean> {
  if (writesPending() > 0) return false;
  if (takeResync()) force = true;
  const current = snapshot();
  if (!force && current && Date.now() - current.syncedAt < SYNC_INTERVAL) return false;
  if (globalThis.__campanellaSync) return globalThis.__campanellaSync;
  const run = (async () => {
    const today = todayRome();
    const from = addDays(today, -WINDOW.back);
    const to = addDays(today, WINDOW.ahead);
    const id = calendarId();
    const startedAt = Date.now();
    const cursor = new Date(startedAt - CLOCK_SLACK).toISOString();
    const before = snapshot();
    if (!force && before && before.from === from && startedAt - before.fullAt < FULL_SYNC_INTERVAL) {
      const changed = await syncChanges(before, cursor).catch(() => null);
      if (changed !== null) return changed;
      // Google refused the incremental read (e.g. too old a cursor): read it all.
    }
    const edits = globalThis.__campanellaEventsEdits ?? 0;
    const raw = new Map<string, Raw>();
    const events: CalEvent[] = [];
    for (const item of await listItems(from, to)) {
      const ev = normalize(item);
      if (!ev) continue;
      raw.set(ev.id, item);
      events.push(ev);
    }
    events.sort(byStart);
    // The app changed an event while the list was in flight: the list may
    // predate that change, so keep the snapshot (syncedAt stays old, and the
    // next sync fetches again) rather than undo it.
    if ((globalThis.__campanellaEventsEdits ?? 0) !== edits || writesPending() > 0) return false;
    const changed = !before || before.from !== from || JSON.stringify(before.events) !== JSON.stringify(events);
    globalThis.__campanellaEvents = { calendarId: id, from, to, raw, events, syncedAt: Date.now(), fullAt: startedAt, cursor };
    if (changed) bump();
    return changed;
  })();
  globalThis.__campanellaSync = run;
  try {
    return await run;
  } finally {
    globalThis.__campanellaSync = undefined;
  }
}

/** Apply to `s` what changed in Google since its cursor; `next` becomes the new one. */
async function syncChanges(s: Snapshot, next: string): Promise<boolean> {
  const edits = globalThis.__campanellaEventsEdits ?? 0;
  const items = await listItems(s.from, s.to, s.cursor);
  // As for a full read: an edit of the app's own may be newer than these.
  if ((globalThis.__campanellaEventsEdits ?? 0) !== edits || writesPending() > 0 || globalThis.__campanellaEvents !== s) return false;
  const byId = new Map(s.events.map((e) => [e.id, e]));
  let changed = false;
  for (const item of items) {
    if (!item.id) continue;
    const ev = normalize(item);
    const old = byId.get(item.id);
    if (ev && inWindow(s, ev)) {
      s.raw.set(ev.id, item);
      if (old && JSON.stringify(old) === JSON.stringify(ev)) continue;
      byId.set(ev.id, ev);
      changed = true;
    } else if (old) {
      // Deleted, or moved out of the window.
      s.raw.delete(item.id);
      byId.delete(item.id);
      changed = true;
    }
  }
  s.cursor = next;
  s.syncedAt = Date.now();
  if (changed) {
    s.events = [...byId.values()].sort(byStart);
    bump();
  }
  return changed;
}

/** Same on screen: Google's answer to a write only adds the link to its own page. */
const looksSame = (a: CalEvent, b: CalEvent) => JSON.stringify({ ...a, htmlLink: null }) === JSON.stringify({ ...b, htmlLink: null });

/**
 * Keep the snapshot in step with a change the app made (or is about to make).
 * The version moves only if pages would show something else, so Google's
 * answer to the app's own write doesn't make the browser reload its pages.
 */
function cachePut(item: Raw) {
  globalThis.__campanellaEventsEdits = (globalThis.__campanellaEventsEdits ?? 0) + 1;
  const s = snapshot();
  const ev = normalize(item);
  if (!s || !item.id) return;
  const old = s.events.find((e) => e.id === item.id);
  const events = s.events.filter((e) => e.id !== item.id);
  if (ev && inWindow(s, ev)) {
    events.push(ev);
    s.raw.set(ev.id, item);
  } else s.raw.delete(item.id);
  s.events = events.sort(byStart);
  if (!(old && ev && inWindow(s, ev) && looksSame(old, ev))) bump();
}

function cacheDrop(eventId: string) {
  globalThis.__campanellaEventsEdits = (globalThis.__campanellaEventsEdits ?? 0) + 1;
  const s = snapshot();
  if (!s) return;
  s.raw.delete(eventId);
  s.events = s.events.filter((e) => e.id !== eventId);
  bump();
}

async function listCached(from: DateStr, to: DateStr): Promise<CalEvent[]> {
  let s = snapshot();
  if (!s) {
    await syncEvents(true);
    s = snapshot();
  }
  if (s && from >= s.from && to <= s.to) return s.events.filter((e) => e.date < to && e.endDate >= from);
  return listRaw(from, to);
}

/** Events touching [from, to) — `to` exclusive. From the snapshot when it covers the range. */
export const listEvents = cache(listCached);

export function eventsOnDay(events: CalEvent[], day: DateStr): CalEvent[] {
  return events.filter((e) => e.date <= day && e.endDate >= day);
}

/** Read straight from Google. */
export async function fetchEvent(eventId: string): Promise<CalEvent> {
  const n = normalize(await fetchRaw(eventId));
  if (!n) throw new NotFoundError("Questo evento è stato cancellato.");
  return n;
}

async function fetchRaw(eventId: string): Promise<Raw> {
  const id = calendarId();
  return withGoogle(async (api) => (await api.events.get({ calendarId: id, eventId, timeZone: APP_TZ, fields: EVENT_FIELDS })).data);
}

/** One event for display: from the snapshot if it holds it, else from Google. */
export const getEvent = cache(async (eventId: string): Promise<CalEvent> => {
  return snapshot()?.events.find((e) => e.id === eventId) ?? fetchEvent(eventId);
});

/**
 * The latest state of an event, for an action deciding what to change: the
 * snapshot, which holds the app's own changes before Google does, else Google.
 * Unlike getEvent, never cached: an action may read again after writing.
 */
export async function readEvent(eventId: string): Promise<CalEvent> {
  const item = snapshot()?.raw.get(eventId);
  const ev = item && normalize(item);
  return ev || fetchEvent(eventId);
}

export type NewEvent = {
  title: string;
  date: DateStr;
  /** Omit for an all-day event. */
  start?: TimeStr;
  end?: TimeStr;
  colorId?: string;
  text?: string;
  meta?: Meta | null;
};

function timing(e: { date: DateStr; start?: TimeStr; end?: TimeStr; endDate?: DateStr }) {
  if (!e.start || !e.end) {
    return { start: { date: e.date }, end: { date: addDays(e.endDate ?? e.date, 1) } };
  }
  return {
    start: { dateTime: localDateTime(e.date, e.start), timeZone: APP_TZ },
    end: { dateTime: localDateTime(e.date, e.end), timeZone: APP_TZ },
  };
}

/**
 * `timing` for events.patch, which merges `start`/`end` with the stored
 * values: the other form is cleared explicitly, or moving a timed event to a
 * whole day (or back) would send both `date` and `dateTime`, which Google refuses.
 */
function patchTiming(e: { date: DateStr; start?: TimeStr; end?: TimeStr }) {
  const t = timing(e);
  if ("date" in t.start) {
    return { start: { ...t.start, dateTime: null, timeZone: null }, end: { ...t.end, dateTime: null, timeZone: null } };
  }
  return { start: { ...t.start, date: null }, end: { ...t.end, date: null } };
}

/**
 * A start or end as Google would store it, for the snapshot's copy of a
 * change it hasn't seen yet: nulls dropped, a wall time ("…T08:00:00" in
 * Europe/Rome) given its offset.
 */
function storedTime(t: calendar_v3.Schema$EventDateTime | undefined): calendar_v3.Schema$EventDateTime | undefined {
  if (!t) return t;
  const out = Object.fromEntries(Object.entries(t).filter(([, v]) => v != null)) as calendar_v3.Schema$EventDateTime;
  const wall = out.dateTime?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:00)?$/);
  if (wall) out.dateTime = fromRome(wall[1], wall[2]).toISOString();
  return out;
}

/** An event after events.patch with `body`, as the snapshot's copy. */
function patched(item: Raw, body: Raw): Raw {
  const next: Raw = { ...item, ...body };
  if (body.start) next.start = storedTime({ ...item.start, ...body.start });
  if (body.end) next.end = storedTime({ ...item.end, ...body.end });
  return next;
}

/** Event ids may be chosen by the app: 5–1024 characters of base32hex (0-9, a-v). */
function newEventId(): string {
  return randomUUID().replaceAll("-", "");
}

/**
 * Create an event. Inside an action it appears at once and reaches Google in
 * the background (writes.ts), under an id chosen here.
 */
export async function createEvent(e: NewEvent): Promise<CalEvent> {
  const calId = calendarId();
  const body: Raw = {
    summary: e.title,
    colorId: e.colorId,
    description: buildDescription(e.text ?? "", e.meta ?? null) || undefined,
    ...timing(e),
  };
  const insert = (requestBody: Raw) =>
    withGoogle(async (api) => {
      try {
        return (await api.events.insert({ calendarId: calId, requestBody, fields: EVENT_FIELDS })).data;
      } catch (err) {
        // A retried insert whose first attempt did arrive: the event is there.
        const e = err as { status?: number; response?: { status?: number } };
        if (requestBody.id && (e.status ?? e.response?.status) === 409) {
          return (await api.events.get({ calendarId: calId, eventId: requestBody.id, fields: EVENT_FIELDS })).data;
        }
        throw err;
      }
    });
  const id = newEventId();
  const draft: Raw = { ...body, id, status: "confirmed", start: storedTime(body.start), end: storedTime(body.end) };
  const s = writesInBackground() ? snapshot() : undefined;
  // Only an event the snapshot will hold is written in the background: later
  // changes to it in this action must find it there, to queue behind it.
  if (!s || !inWindow(s, normalize(draft)!)) {
    const saved = await insert(body);
    cachePut(saved);
    return normalize(saved)!;
  }
  cachePut(draft);
  queueWrite([id], async () => {
    const saved = await insert({ ...body, id });
    return () => cachePut(saved);
  });
  return normalize(draft)!;
}

/**
 * Read-modify-write of the meta block. Only the description is sent back, so
 * edits made meanwhile to the title or time in Google Calendar are kept. In
 * the background, `fn` runs twice: now on the snapshot's copy (its errors
 * reach the caller at once) and again on Google's when the write goes out.
 */
export async function updateMeta(eventId: string, fn: (meta: Meta, ev: CalEvent) => Meta | null): Promise<CalEvent> {
  const calId = calendarId();
  const send = () =>
    withGoogle(async (api) => {
      const current = await api.events.get({ calendarId: calId, eventId, fields: EVENT_FIELDS });
      const ev = normalize(current.data);
      if (!ev) throw new NotFoundError("Questo evento è stato cancellato.");
      const description = updateDescription(current.data.description, (m) => fn(m, ev));
      return (await api.events.patch({ calendarId: calId, eventId, requestBody: { description }, fields: EVENT_FIELDS })).data;
    });
  const item = writesInBackground() ? snapshot()?.raw.get(eventId) : undefined;
  const ev = item && normalize(item);
  if (!item || !ev) {
    const saved = await send();
    cachePut(saved);
    return normalize(saved)!;
  }
  const draft: Raw = { ...item, description: updateDescription(item.description, (m) => fn(m, ev)) };
  cachePut(draft);
  queueWrite([eventId], async () => {
    const saved = await send();
    return () => cachePut(saved);
  });
  return normalize(draft)!;
}

type EventPatch = { title?: string; date?: DateStr; start?: TimeStr; end?: TimeStr; colorId?: string; text?: string };

function patchBody(current: Raw, patch: EventPatch, metaFn?: (meta: Meta) => Meta | null): Raw {
  const body: Raw = {};
  if (patch.title !== undefined) body.summary = patch.title;
  if (patch.colorId !== undefined) body.colorId = patch.colorId;
  if (patch.date !== undefined) Object.assign(body, patchTiming({ date: patch.date, start: patch.start, end: patch.end }));
  if (patch.text !== undefined || metaFn) {
    const parsed = parseDescription(current.description);
    if (parsed.broken && metaFn) throw new GoogleError("Il blocco dati di questo evento è danneggiato.");
    const text = patch.text !== undefined ? patch.text : parsed.text;
    const meta = metaFn ? metaFn(parsed.meta ?? { v: 1 }) : parsed.meta;
    body.description = buildDescription(text, meta);
  }
  return body;
}

export async function patchEvent(eventId: string, patch: EventPatch, metaFn?: (meta: Meta) => Meta | null): Promise<CalEvent> {
  const calId = calendarId();
  const send = () =>
    withGoogle(async (api) => {
      const current = await api.events.get({ calendarId: calId, eventId, fields: EVENT_FIELDS });
      const requestBody = patchBody(current.data, patch, metaFn);
      return (await api.events.patch({ calendarId: calId, eventId, requestBody, fields: EVENT_FIELDS })).data;
    });
  const item = writesInBackground() ? snapshot()?.raw.get(eventId) : undefined;
  if (!item) {
    const saved = await send();
    cachePut(saved);
    return normalize(saved)!;
  }
  const draft = patched(item, patchBody(item, patch, metaFn));
  cachePut(draft);
  queueWrite([eventId], async () => {
    const saved = await send();
    return () => cachePut(saved);
  });
  return normalize(draft)!;
}

export async function deleteEvent(eventId: string): Promise<void> {
  const calId = calendarId();
  const send = async () => {
    try {
      await withGoogle((api) => api.events.delete({ calendarId: calId, eventId }));
    } catch (e) {
      // Already gone: that is what was asked.
      if (!(e instanceof NotFoundError)) throw e;
    }
  };
  if (!writesInBackground() || !snapshot()?.raw.has(eventId)) {
    await send();
    cacheDrop(eventId);
    return;
  }
  cacheDrop(eventId);
  queueWrite([eventId], async () => {
    await send();
    return () => cacheDrop(eventId);
  });
}

export async function listCalendars() {
  return withGoogle(async (api) => {
    const res = await api.calendarList.list({ minAccessRole: "writer", maxResults: 250 });
    return (res.data.items ?? []).map((c) => ({
      id: c.id!,
      name: c.summaryOverride || c.summary || c.id!,
      color: c.backgroundColor ?? null,
      primary: !!c.primary,
    }));
  });
}

export function roleColor(role: keyof ReturnType<typeof getColors>): string {
  return getColors()[role];
}

export function daysBetween(from: DateStr, to: DateStr): DateStr[] {
  return Array.from({ length: Math.max(0, diffDays(from, to)) }, (_, i) => addDays(from, i));
}
