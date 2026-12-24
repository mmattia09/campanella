/**
 * Date/time helpers pinned to Europe/Rome.
 *
 * The app never relies on the process or browser time zone: every conversion
 * goes through Intl with an explicit `timeZone`. Calendar days are plain
 * "YYYY-MM-DD" strings and wall-clock times are "HH:mm" strings; instants are
 * Date objects or RFC 3339 strings.
 */

export const APP_TZ = "Europe/Rome";

export type DateStr = string; // YYYY-MM-DD
export type TimeStr = string; // HH:mm

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function zonedParts(d: Date) {
  const out: Record<string, number> = {};
  for (const p of partsFormatter.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Wall-clock date and time in Rome for an instant. */
export function toRome(d: Date | string): { date: DateStr; time: TimeStr; minutes: number } {
  const p = zonedParts(typeof d === "string" ? new Date(d) : d);
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
    minutes: p.hour * 60 + p.minute,
  };
}

/** Offset of Rome from UTC, in minutes, at an instant (60 or 120). */
function offsetAt(ms: number): number {
  const p = zonedParts(new Date(ms));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The instant at which Rome's wall clock shows `date` `time`. */
export function fromRome(date: DateStr, time: TimeStr = "00:00"): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes settle the offset, DST transitions included.
  let ms = naive - offsetAt(naive) * 60000;
  ms = naive - offsetAt(ms) * 60000;
  return new Date(ms);
}

/** "2026-12-03T08:00:00" — local date-time for Google with timeZone=Europe/Rome. */
export function localDateTime(date: DateStr, time: TimeStr): string {
  return `${date}T${time}:00`;
}

export function todayRome(now: Date = new Date()): DateStr {
  return toRome(now).date;
}

export function nowMinutesRome(now: Date = new Date()): number {
  return toRome(now).minutes;
}

export function addDays(date: DateStr, n: number): DateStr {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** ISO weekday: Monday = 1 … Sunday = 7. */
export function weekdayOf(date: DateStr): number {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function startOfWeek(date: DateStr): DateStr {
  return addDays(date, 1 - weekdayOf(date));
}

export function diffDays(a: DateStr, b: DateStr): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

/** A real calendar day as "YYYY-MM-DD" (not 2026-02-31, which Date.parse rolls over). */
export function isDateStr(s: unknown): s is DateStr {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
}

export function isTimeStr(s: unknown): s is TimeStr {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function toMinutes(t: TimeStr): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(n: number): TimeStr {
  const c = Math.max(0, Math.min(24 * 60 - 1, Math.round(n)));
  return `${pad(Math.floor(c / 60))}:${pad(c % 60)}`;
}

export const WEEKDAYS = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
export const WEEKDAYS_SHORT = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];

const longFmt = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const shortFmt = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

function utcNoon(date: DateStr) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** "giovedì 3 dicembre" */
export function formatDateLong(date: DateStr): string {
  return longFmt.format(utcNoon(date));
}

/** "gio 3 dic" */
export function formatDateShort(date: DateStr): string {
  return shortFmt.format(utcNoon(date)).replace(/\./g, "");
}

/** "oggi", "domani", "ieri" or the short date. */
export function relativeDay(date: DateStr, today: DateStr = todayRome()): string {
  const d = diffDays(today, date);
  if (d === 0) return "oggi";
  if (d === 1) return "domani";
  if (d === -1) return "ieri";
  return formatDateShort(date);
}

/** How far a day is: "oggi", "domani", "tra 4 giorni" ("ieri", "3 giorni fa"). */
export function daysAway(date: DateStr, today: DateStr = todayRome()): string {
  const d = diffDays(today, date);
  if (Math.abs(d) <= 1) return relativeDay(date, today);
  return d > 0 ? `tra ${d} giorni` : `${-d} giorni fa`;
}

/** "3ª" */
export function ordinal(n: number): string {
  return `${n}ª`;
}

/** 0.25 → "15 min", 1 → "1 h", 1.5 → "1 h 30". */
export function formatHours(h: number): string {
  const total = Math.round(h * 60);
  if (total < 60) return `${total} min`;
  const m = total % 60;
  return m ? `${Math.floor(total / 60)} h ${String(m).padStart(2, "0")}` : `${total / 60} h`;
}
