#!/usr/bin/env node
/**
 * A fake Google Calendar API for developing and testing Campanella without a
 * Google account: an in-memory calendar of made-up lessons, tests and tasks
 * around today, served over plain HTTP. Nothing is persisted.
 *
 *   node scripts/fake-calendar.mjs --seed-db ./data/dev.db   # sign-in data for the app
 *   node scripts/fake-calendar.mjs                           # serve on :4010
 *
 * then run the app with DATABASE_PATH=./data/dev.db and
 * GOOGLE_API_ROOT=http://localhost:4010/ (development only).
 *
 * To try how the app handles slow or failing saves:
 *   WRITE_DELAY_MS=2000 node scripts/fake-calendar.mjs     # every write takes 2 s
 *   curl -X POST localhost:4010/fake/fail-next             # the next write fails (500)
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const TZ = "Europe/Rome";
const CAL = "fake-school-calendar";
const PORT = Number(process.env.PORT || 4010);
const WRITE_DELAY = Number(process.env.WRITE_DELAY_MS || 0);
let failNext = 0;

/* ---------------------------------------------------------------- dates */

const ymd = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday

/** "+01:00" or "+02:00": Rome's offset on that day at that time. */
function offset(day, time) {
  const guess = new Date(`${day}T${time}:00Z`);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(guess).find((p) => p.type === "timeZoneName").value;
  return name === "GMT" ? "+00:00" : name.slice(3);
}
const rome = (day, time) => `${day}T${time}:00${offset(day, time)}`;

/** A dateTime the app sent (local wall time + timeZone) in the RFC 3339 form Google returns. */
function withOffset(t) {
  if (!t?.dateTime) return t;
  if (/[+-]\d\d:\d\d$|Z$/.test(t.dateTime)) return t;
  const [day, time] = t.dateTime.split("T");
  return { dateTime: rome(day, time.slice(0, 5)), timeZone: t.timeZone ?? TZ };
}
const startMs = (e) => Date.parse(e.start.dateTime ?? `${e.start.date}T00:00:00${offset(e.start.date, "00:00")}`);
const endMs = (e) => Date.parse(e.end.dateTime ?? `${e.end.date}T00:00:00${offset(e.end.date, "00:00")}`);

/* ----------------------------------------------------------------- seed */

const block = (meta) => `--- campanella ---\n${JSON.stringify({ v: 1, ...meta })}\n--- /campanella ---`;

/** Made-up timetable: five 1-hour periods from 8:00, a break, Monday to Friday. */
const TIMETABLE = [
  ["italiano", "italiano", "storia", "inglese", "fisica"],
  ["[Latino]", "chimica", "chimica", "arte", "filosofia"],
  ["inglese", "fisica", "italiano", "scienze", "storia"],
  ["filosofia", "filosofia", "educazione fisica", "educazione fisica", "[Latino]"],
  ["scienze", "arte", "inglese", "italiano", "chimica"],
];
const PERIODS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"];

const now = () => new Date().toISOString();

function seed() {
  const today = ymd(new Date());
  const events = new Map();
  const add = (e) => {
    const id = e.id ?? randomUUID().replaceAll("-", "");
    events.set(id, { kind: "calendar#event", status: "confirmed", htmlLink: `https://calendar.google.com/fake/${id}`, updated: now(), ...e, id });
    return id;
  };
  const timed = (day, from, to) => ({ start: { dateTime: rome(day, from), timeZone: TZ }, end: { dateTime: rome(day, to), timeZone: TZ } });
  const allDay = (day, days = 1) => ({ start: { date: day }, end: { date: addDays(day, days) } });

  const lessonIds = new Map();
  for (let i = -28; i <= 28; i++) {
    const day = addDays(today, i);
    const wd = weekday(day);
    if (wd > 4) continue;
    const row = TIMETABLE[wd];
    for (let p = 0; p < row.length; p++) {
      // Two consecutive periods of the same subject are one lesson event.
      if (p > 0 && row[p - 1] === row[p]) continue;
      let end = p + 1;
      while (row[end] === row[p]) end++;
      const series = `lesson${wd}${p}`;
      const id = `${series}_${day.replaceAll("-", "")}`;
      add({ id, recurringEventId: series, summary: row[p], ...timed(day, PERIODS[p], PERIODS[end]) });
      lessonIds.set(`${day}#${p}`, id);
    }
    add({ id: `break${wd}_${day.replaceAll("-", "")}`, recurringEventId: `break${wd}`, summary: "ricreazione", ...timed(day, "10:50", "11:00") });
  }
  const lessonOn = (offsetDays, period) => {
    let day = addDays(today, offsetDays);
    while (weekday(day) > 4) day = addDays(day, 1);
    return { day, id: lessonIds.get(`${day}#${period}`) ?? lessonIds.get(`${day}#${period - 1}`) };
  };
  const school = (n) => {
    let day = addDays(today, n);
    while (weekday(day) > 4) day = addDays(day, n < 0 ? -1 : 1);
    return day;
  };

  // Tests, substitutions and events, some already over and waiting for "è successo?".
  add({ summary: "verifica di fisica", colorId: "11", description: block({ kind: "verifica", subject: "fisica", periods: [5] }), ...timed(school(-2), "12:00", "13:00") });
  add({ summary: "supplenza di storia", colorId: "5", description: block({ kind: "supplenza", subject: "storia" }), ...timed(school(-1), "10:00", "10:50") });
  add({
    summary: "assemblea d'istituto con un titolo particolarmente lungo per vedere come va a capo nelle schede",
    colorId: "3",
    description: "In aula magna.\n\n" + block({ kind: "evento" }),
    ...timed(school(-1), "11:00", "13:00"),
  });
  add({ summary: "interrogazione di storia", colorId: "11", description: block({ kind: "verifica", subject: "storia", periods: [3] }), ...timed(school(2), "10:00", "11:00") });
  add({ summary: "gita a Firenze", colorId: "3", description: block({ kind: "evento" }), ...allDay(school(4)) });
  add({ summary: "verifica di chimica", colorId: "11", description: block({ kind: "verifica", subject: "chimica" }), ...timed(school(6), "09:00", "11:00") });

  // Tasks: on lessons, on their own all-day event, overdue, done; and sessions.
  const attach = (lesson, tasks) => {
    const ev = events.get(lesson.id);
    if (ev) ev.description = block({ tasks });
  };
  attach(lessonOn(1, 0), [{ id: "t-read", title: "leggere il capitolo 4 e fare un riassunto", subject: "italiano", due: school(1), hours: 1.5 }]);
  attach(lessonOn(-1, 3), [{ id: "t-late", title: "workbook unit 5", subject: "inglese", due: school(-1), hours: 0.5 }]);
  attach(lessonOn(3, 4), [
    { id: "t-ex", title: "esercizi pag. 112 n. 4–9", subject: "fisica", due: school(3), hours: 1 },
    { id: "t-done", title: "schema delle forze", subject: "fisica", due: school(3), hours: 0.5, done: true },
  ]);
  add({
    summary: "compito di storia: ripassare la rivoluzione francese",
    colorId: "6",
    description: block({ kind: "compito", tasks: [{ id: "t-rev", title: "ripassare la rivoluzione francese", subject: "storia", due: school(2), hours: 2 }] }),
    ...allDay(school(2)),
  });
  add({ summary: "studio", colorId: "2", description: block({ allocations: [{ taskId: "t-rev", hours: 1, title: "ripassare la rivoluzione francese" }] }), ...timed(today, "15:00", "17:00") });
  add({
    summary: "compiti di italiano: leggere il capitolo 4 e fare un riassunto",
    colorId: "2",
    description: block({ kind: "sessione", allocations: [{ taskId: "t-read", hours: 1, title: "leggere il capitolo 4 e fare un riassunto" }] }),
    ...timed(addDays(today, -1), "16:00", "17:00"),
  });
  return events;
}

/* --------------------------------------------------------------- server */

const events = seed();

/**
 * Like Google: deleted events stay as "cancelled" and are listed only with
 * showDeleted or updatedMin (changes since then, deletions included).
 */
function list(url) {
  const min = Date.parse(url.searchParams.get("timeMin") ?? "1970-01-01T00:00:00Z");
  const max = Date.parse(url.searchParams.get("timeMax") ?? "2100-01-01T00:00:00Z");
  const since = url.searchParams.get("updatedMin");
  const deleted = !!since || url.searchParams.get("showDeleted") === "true";
  const items = [...events.values()]
    .filter((e) => startMs(e) < max && endMs(e) > min)
    .filter((e) => (deleted || e.status !== "cancelled") && (!since || e.updated >= new Date(since).toISOString()))
    .sort((a, b) => startMs(a) - startMs(b));
  console.log(`list ${since ? `changes since ${since}` : "full"}: ${items.length} events`);
  return { kind: "calendar#events", timeZone: TZ, items };
}

function clean(e) {
  for (const k of ["start", "end"]) {
    if (!e[k]) continue;
    e[k] = withOffset(Object.fromEntries(Object.entries(e[k]).filter(([, v]) => v != null)));
  }
  return e;
}

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};

async function body(req) {
  let s = "";
  for await (const chunk of req) s += chunk;
  return s ? JSON.parse(s) : {};
}

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname.replace(/^\/calendar\/v3/, "");
  if (url.pathname === "/fake/fail-next" && req.method === "POST") {
    failNext++;
    return send(res, 200, { failNext });
  }
  if (req.method !== "GET") {
    if (WRITE_DELAY) await new Promise((r) => setTimeout(r, WRITE_DELAY));
    if (failNext > 0) {
      failNext--;
      console.log(`${req.method} ${url.pathname}: failing on purpose`);
      return send(res, 500, { error: { code: 500, message: "Backend Error (fake)" } });
    }
  }
  if (path === "/users/me/calendarList") {
    return send(res, 200, { items: [{ id: CAL, summary: "Scuola (finto)", accessRole: "owner", backgroundColor: "#7986cb", primary: false }] });
  }
  const m = path.match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
  if (!m) return send(res, 404, { error: { code: 404, message: "Not found" } });
  const id = m[2] && decodeURIComponent(m[2]);
  if (!id && req.method === "GET") return send(res, 200, list(url));
  if (!id && req.method === "POST") {
    const input = await body(req);
    // Like Google: the client may choose the id (base32hex, 5–1024 chars).
    if (input.id && events.has(input.id)) return send(res, 409, { error: { code: 409, message: "The requested identifier already exists." } });
    const ev = clean({ ...input, id: input.id || randomUUID().replaceAll("-", "") });
    events.set(ev.id, { kind: "calendar#event", status: "confirmed", htmlLink: `https://calendar.google.com/fake/${ev.id}`, ...ev, updated: now() });
    return send(res, 200, events.get(ev.id));
  }
  const ev = events.get(id);
  if (!ev || (ev.status === "cancelled" && req.method !== "GET")) return send(res, 404, { error: { code: 404, message: "Not Found" } });
  if (req.method === "GET") return send(res, 200, ev);
  if (req.method === "PATCH" || req.method === "PUT") {
    const patch = await body(req);
    const next = clean({ ...ev, ...patch, id, start: { ...ev.start, ...patch.start }, end: { ...ev.end, ...patch.end }, updated: now() });
    events.set(id, next);
    return send(res, 200, next);
  }
  if (req.method === "DELETE") {
    events.set(id, { ...ev, status: "cancelled", updated: now() });
    return send(res, 204);
  }
  return send(res, 405, { error: { code: 405, message: "Method not allowed" } });
}

/* ------------------------------------------------------------- seed-db */

async function seedDb(path) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth (id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, name TEXT, refresh_token TEXT,
  access_token TEXT, expiry INTEGER, invalid INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);`);
  const set = db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)");
  set.run("owner", JSON.stringify("owner@example.com"));
  set.run("calendar", JSON.stringify({ id: CAL, name: "Scuola (finto)", color: "#7986cb" }));
  // A far expiry: the app never tries to refresh the (fake) token.
  db.prepare("INSERT OR REPLACE INTO oauth (id, email, name, refresh_token, access_token, expiry, invalid, updated_at) VALUES (1, ?, ?, ?, ?, ?, 0, ?)").run(
    "owner@example.com",
    "Owner",
    "fake-refresh",
    "fake-access",
    Date.now() + 365 * 86400000,
    new Date().toISOString(),
  );
  console.log(`Seeded ${path}: owner@example.com, calendar ${CAL}.`);
}

const seedArg = process.argv.indexOf("--seed-db");
if (seedArg > 0) await seedDb(process.argv[seedArg + 1] ?? "./data/dev.db");
else {
  createServer((req, res) => handle(req, res).catch((e) => send(res, 500, { error: { code: 500, message: String(e) } }))).listen(PORT, () =>
    console.log(`Fake Google Calendar on http://localhost:${PORT}/ (${events.size} events)`),
  );
}
