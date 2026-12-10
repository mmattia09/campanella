import "server-only";
import { cache } from "react";
import type { calendar_v3 } from "@googleapis/calendar";
import { getCalendar, getColors } from "./config";
import { GoogleError, googleStatus, NotFoundError, SetupError, withGoogle } from "./google";
import { parseDescription, updateDescription, userTextPlain, buildDescription, type Meta } from "./meta";
import { addDays, APP_TZ, diffDays, fromRome, localDateTime, todayRome, toRome, type DateStr, type TimeStr } from "./time";
import { classify, cleanTitle, type CalEvent } from "./event-model";

export type { CalEvent } from "./event-model";

function calendarId(): string {
  const c = getCalendar();
  if (!c) throw new SetupError("Scegli prima il calendario della scuola.");
  return c.id;
}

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
  const id = calendarId();
  return withGoogle(async (api) => {
    const out: CalEvent[] = [];
    let pageToken: string | undefined;
    do {
      const res = await api.events.list({
        calendarId: id,
        timeMin: fromRome(from).toISOString(),
        timeMax: fromRome(to).toISOString(),
        singleEvents: true,
        orderBy: "startTime",
        maxResults: 2500,
        timeZone: APP_TZ,
        pageToken,
      });
      for (const ev of res.data.items ?? []) {
        const n = normalize(ev);
        if (n) out.push(n);
      }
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
 * the app's own changes are applied to it as they are made. `version` goes up
 * whenever the snapshot changes, so a client can tell its pages are stale.
 */

const WINDOW = { back: 62, ahead: 190 };
/** A sync sooner than this after the last one is skipped unless forced. */
const SYNC_INTERVAL = 20_000;

type Snapshot = { calendarId: string; from: DateStr; to: DateStr; events: CalEvent[]; syncedAt: number };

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

/**
 * Fetch the window from Google and replace the snapshot. Returns whether
 * anything changed. Concurrent calls share one request.
 */
export async function syncEvents(force = false): Promise<boolean> {
  const current = snapshot();
  if (!force && current && Date.now() - current.syncedAt < SYNC_INTERVAL) return false;
  if (globalThis.__campanellaSync) return globalThis.__campanellaSync;
  const run = (async () => {
    const today = todayRome();
    const from = addDays(today, -WINDOW.back);
    const to = addDays(today, WINDOW.ahead);
    const id = calendarId();
    const edits = globalThis.__campanellaEventsEdits ?? 0;
    const events = (await listRaw(from, to)).sort(byStart);
    // The app changed an event while the list was in flight: the list may
    // predate that change, so keep the snapshot (syncedAt stays old, and the
    // next sync fetches again) rather than undo it.
    if ((globalThis.__campanellaEventsEdits ?? 0) !== edits) return false;
    const before = snapshot();
    const changed = !before || before.from !== from || JSON.stringify(before.events) !== JSON.stringify(events);
    globalThis.__campanellaEvents = { calendarId: id, from, to, events, syncedAt: Date.now() };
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

/** Keep the snapshot in step with a change the app just made. */
function cachePut(ev: CalEvent) {
  globalThis.__campanellaEventsEdits = (globalThis.__campanellaEventsEdits ?? 0) + 1;
  const s = snapshot();
  if (!s) return;
  const events = s.events.filter((e) => e.id !== ev.id);
  if (ev.date < s.to && ev.endDate >= s.from) events.push(ev);
  s.events = events.sort(byStart);
  bump();
}

function cacheDrop(eventId: string) {
  globalThis.__campanellaEventsEdits = (globalThis.__campanellaEventsEdits ?? 0) + 1;
  const s = snapshot();
  if (!s) return;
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

/** Uncached read, for mutations that must see the latest state. */
export async function fetchEvent(eventId: string): Promise<CalEvent> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const res = await api.events.get({ calendarId: id, eventId, timeZone: APP_TZ });
    const n = normalize(res.data);
    if (!n) throw new NotFoundError("Questo evento è stato cancellato.");
    return n;
  });
}

/** One event for display: from the snapshot if it holds it, else from Google. */
export const getEvent = cache(async (eventId: string): Promise<CalEvent> => {
  return snapshot()?.events.find((e) => e.id === eventId) ?? fetchEvent(eventId);
});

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

export async function createEvent(e: NewEvent): Promise<CalEvent> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const res = await api.events.insert({
      calendarId: id,
      requestBody: {
        summary: e.title,
        colorId: e.colorId,
        description: buildDescription(e.text ?? "", e.meta ?? null) || undefined,
        ...timing(e),
      },
    });
    const ev = normalize(res.data)!;
    cachePut(ev);
    return ev;
  });
}

/**
 * Read-modify-write of the meta block. Only the description is sent back, so
 * edits made meanwhile to the title or time in Google Calendar are kept.
 */
export async function updateMeta(eventId: string, fn: (meta: Meta, ev: CalEvent) => Meta | null): Promise<CalEvent> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const current = await api.events.get({ calendarId: id, eventId });
    const ev = normalize(current.data);
    if (!ev) throw new NotFoundError("Questo evento è stato cancellato.");
    const description = updateDescription(current.data.description, (m) => fn(m, ev));
    const res = await api.events.patch({ calendarId: id, eventId, requestBody: { description } });
    const updated = normalize(res.data)!;
    cachePut(updated);
    return updated;
  });
}

export async function patchEvent(
  eventId: string,
  patch: { title?: string; date?: DateStr; start?: TimeStr; end?: TimeStr; colorId?: string; text?: string },
  metaFn?: (meta: Meta) => Meta | null,
): Promise<CalEvent> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const current = await api.events.get({ calendarId: id, eventId });
    const body: calendar_v3.Schema$Event = {};
    if (patch.title !== undefined) body.summary = patch.title;
    if (patch.colorId !== undefined) body.colorId = patch.colorId;
    if (patch.date !== undefined) Object.assign(body, patchTiming({ date: patch.date, start: patch.start, end: patch.end }));
    if (patch.text !== undefined || metaFn) {
      const parsed = parseDescription(current.data.description);
      if (parsed.broken && metaFn) throw new GoogleError("Il blocco dati di questo evento è danneggiato.");
      const text = patch.text !== undefined ? patch.text : parsed.text;
      const meta = metaFn ? metaFn(parsed.meta ?? { v: 1 }) : parsed.meta;
      body.description = buildDescription(text, meta);
    }
    const res = await api.events.patch({ calendarId: id, eventId, requestBody: body });
    const updated = normalize(res.data)!;
    cachePut(updated);
    return updated;
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  const id = calendarId();
  await withGoogle((api) => api.events.delete({ calendarId: id, eventId }));
  cacheDrop(eventId);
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
