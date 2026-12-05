import "server-only";
import { cache } from "react";
import type { calendar_v3 } from "@googleapis/calendar";
import { getCalendar, getColors } from "./config";
import { GoogleError, SetupError, withGoogle } from "./google";
import { parseDescription, updateDescription, userTextPlain, buildDescription, type Meta } from "./meta";
import { addDays, APP_TZ, diffDays, fromRome, localDateTime, toRome, type DateStr, type TimeStr } from "./time";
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

/** Events touching [from, to) — `to` exclusive. Deduplicated per request. */
export const listEvents = cache(listRaw);

export function eventsOnDay(events: CalEvent[], day: DateStr): CalEvent[] {
  return events.filter((e) => e.date <= day && e.endDate >= day);
}

/** Uncached read, for mutations that must see the latest state. */
export async function fetchEvent(eventId: string): Promise<CalEvent> {
  const id = calendarId();
  return withGoogle(async (api) => {
    const res = await api.events.get({ calendarId: id, eventId, timeZone: APP_TZ });
    const n = normalize(res.data);
    if (!n) throw new GoogleError("Questo evento è stato cancellato.");
    return n;
  });
}

export const getEvent = cache(fetchEvent);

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
    return normalize(res.data)!;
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
    if (!ev) throw new GoogleError("Questo evento è stato cancellato.");
    const description = updateDescription(current.data.description, (m) => fn(m, ev));
    const res = await api.events.patch({ calendarId: id, eventId, requestBody: { description } });
    return normalize(res.data)!;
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
    if (patch.date !== undefined) Object.assign(body, timing({ date: patch.date, start: patch.start, end: patch.end }));
    if (patch.text !== undefined || metaFn) {
      const parsed = parseDescription(current.data.description);
      if (parsed.broken && metaFn) throw new GoogleError("Il blocco dati di questo evento è danneggiato.");
      const text = patch.text !== undefined ? patch.text : parsed.text;
      const meta = metaFn ? metaFn(parsed.meta ?? { v: 1 }) : parsed.meta;
      body.description = buildDescription(text, meta);
    }
    const res = await api.events.patch({ calendarId: id, eventId, requestBody: body });
    return normalize(res.data)!;
  });
}

export async function deleteEvent(eventId: string): Promise<void> {
  const id = calendarId();
  await withGoogle((api) => api.events.delete({ calendarId: id, eventId }));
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
