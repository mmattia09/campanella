/**
 * The app's view of a calendar event, plus the pure logic built on it
 * (classification, overlap layout, task progress). Safe for client code.
 */
import type { Allocation, Meta, Task } from "./meta";
import { formatHours, fromMinutes, toRome, type DateStr, type TimeStr } from "./time";

export type EventKind = "lezione" | "pausa" | "verifica" | "evento" | "supplenza" | "sessione" | "compito" | "blocco" | "altro";

export type CalEvent = {
  id: string;
  title: string;
  colorId: string | null;
  allDay: boolean;
  date: DateStr;
  /** Last day covered (inclusive). */
  endDate: DateStr;
  start: TimeStr | null;
  end: TimeStr | null;
  /** Minutes from midnight in Rome, on `date`. All-day: 0 → 1440. */
  startMin: number;
  endMin: number;
  startISO: string;
  endISO: string;
  /** The user's free text, as plain text. */
  text: string;
  meta: Meta | null;
  broken: boolean;
  recurring: boolean;
  location: string | null;
  htmlLink: string | null;
  kind: EventKind;
};

const VERIFICA_RE = /\b(verifica|verifiche|compito in classe|interrogazion\w*|test|esame|simulazione|prova|presentazione)\b/i;
const BLOCCO_RE = /\b(compiti|studio|studiare|homework|study)\b/i;
const SUPPLENZA_RE = /\bsupplenz[ae]\b/i;
const PAUSA_RE = /\b(ricreazione|intervallo|pausa)\b/i;
const BRACKETED_RE = /^\s*\[\s*(.*?)\s*\]\s*$/;

/**
 * Title as shown in the app: a timetable written as "[ matematica ]" (a common
 * way to tell lessons apart in Google Calendar) loses its brackets.
 */
export function cleanTitle(title: string): string {
  const m = BRACKETED_RE.exec(title);
  return m?.[1] ? m[1] : title.trim();
}

/** `e.title` here is the raw calendar title, before `cleanTitle`. */
export function classify(e: Omit<CalEvent, "kind">): EventKind {
  if (e.meta?.kind) return e.meta.kind;
  if (e.meta?.allocations?.length) return "blocco";
  if (e.meta?.tasks?.length && e.allDay) return "compito";
  if (SUPPLENZA_RE.test(e.title)) return "supplenza";
  if (VERIFICA_RE.test(e.title)) return "verifica";
  if (!e.allDay && BLOCCO_RE.test(e.title)) return "blocco";
  if (!e.allDay && PAUSA_RE.test(e.title)) return "pausa";
  if (!e.allDay && (e.recurring || BRACKETED_RE.test(e.title))) return "lezione";
  return "altro";
}

/** An oral test: added as one, or a test called "interrogazione". */
export function isOral(e: Pick<CalEvent, "kind" | "title" | "meta">): boolean {
  return e.kind === "verifica" && (e.meta?.oral ?? /\binterrogazion/i.test(e.title));
}

/** Can be changed from the app: tests, substitutions and events, not lessons (a series) nor what tasks write. */
export function canEditEvent(e: Pick<CalEvent, "kind" | "recurring" | "broken">): boolean {
  return (e.kind === "verifica" || e.kind === "evento" || e.kind === "supplenza") && !e.recurring && !e.broken;
}

/** The title of the task for studying for a test: "studiare per l'interrogazione di storia". */
export function studyTitle(e: Pick<CalEvent, "kind" | "title" | "meta">): string {
  const oral = isOral(e);
  const name = oral ? "interrogazione" : "verifica";
  const what = new RegExp(`^${name}\\b`, "i").test(e.title) ? lowerFirst(e.title) : `${name}${e.meta?.subject ? ` di ${e.meta.subject}` : ""}`;
  return `studiare per ${oral ? "l'" : "la "}${what}`;
}

/** Can host homework sessions: a "compiti"/"studio" block or a session event. */
export function isHomeworkBlock(e: CalEvent): boolean {
  return !e.allDay && (e.kind === "blocco" || e.kind === "sessione");
}

/** Events whose outcome the app asks about once they are over. */
export function needsOutcome(e: CalEvent, now: Date = new Date()): boolean {
  if (e.kind !== "verifica" && e.kind !== "evento" && e.kind !== "supplenza") return false;
  // Only events the app knows about, or recognised tests and substitutions, from the last 3 weeks.
  if (!e.meta?.kind && e.kind === "evento") return false;
  const end = new Date(e.endISO).getTime();
  if (end > now.getTime()) return false;
  if (now.getTime() - end > 21 * 86400000) return false;
  return !e.meta?.outcome;
}

/**
 * A test or substitution of its own (not a lesson occurrence renamed in Google
 * Calendar) takes the place of the lessons it overlaps: answering "sì" removes
 * those occurrences, "no" removes the test or substitution itself.
 */
export function replacesLessons(e: CalEvent): boolean {
  return (e.kind === "verifica" || e.kind === "supplenza") && !e.recurring && !e.allDay;
}

/** Kinds that can take the place of lessons when the user says so (an outing, a competition…). */
export function canReplaceLessons(e: CalEvent): boolean {
  return (e.kind === "verifica" || e.kind === "supplenza" || e.kind === "evento" || e.kind === "altro") && !e.recurring && e.date === e.endDate;
}

/** What is left of a lesson occurrence once an event takes part of its time. */
export type LessonCut = {
  lesson: CalEvent;
  /** The parts still taught: none (delete it), one (shorten it) or two (split it). */
  keep: { start: TimeStr; end: TimeStr }[];
  /** It carries tasks or sessions: left as it is rather than lose them. */
  locked: boolean;
};

/** Leftovers shorter than this are dropped instead of kept as a lesson. */
const MIN_LESSON_PIECE = 15;

/** The lesson occurrences `e` overlaps on its day, each with the part `e` doesn't cover. */
export function lessonCuts(e: CalEvent, sameDay: CalEvent[]): LessonCut[] {
  if (!canReplaceLessons(e)) return [];
  return sameDay
    .filter((l) => l.id !== e.id && l.kind === "lezione" && !l.allDay && l.date === e.date && l.startMin < e.endMin && l.endMin > e.startMin)
    .map((l) => ({
      lesson: l,
      keep: [
        [l.startMin, Math.min(l.endMin, e.startMin)],
        [Math.max(l.startMin, e.endMin), l.endMin],
      ]
        .filter(([a, b]) => b - a >= MIN_LESSON_PIECE)
        .map(([a, b]) => ({ start: fromMinutes(a), end: fromMinutes(b) })),
      locked: !!(l.meta?.tasks?.length || l.meta?.allocations?.length),
    }));
}

/** "Storia 09:00–11:00: resta 10:00–11:00", for the confirmation and the outcome prompt. */
export function describeCut(c: LessonCut): string {
  const head = `${cleanTitle(c.lesson.title)} ${c.lesson.start}–${c.lesson.end}`;
  if (c.locked) return `${head}: la lascio, ha dei compiti`;
  if (!c.keep.length) return `${head}: eliminata`;
  return `${head}: resta ${c.keep.map((k) => `${k.start}–${k.end}`).join(" e ")}`;
}

/**
 * `e` as seen on `day`: a timed event that crosses midnight covers, on each
 * day it touches, only that day's part (`startMin`/`endMin` otherwise refer
 * to its first day).
 */
export function onDay(e: CalEvent, day: DateStr): CalEvent {
  if (e.allDay || (e.date === day && e.endDate === day)) return e;
  const startMin = e.date < day ? 0 : e.startMin;
  const endMin = e.endDate > day ? 24 * 60 : toRome(e.endISO).minutes;
  return { ...e, startMin, endMin };
}

export function isPast(e: CalEvent, now: Date = new Date()): boolean {
  return new Date(e.endISO).getTime() <= now.getTime();
}

/**
 * `over`: two columns, lessons on the left and what was added on the right.
 * Where columns are too narrow to split (a phone's week) the added event is
 * drawn over the lesson instead; `covered` then says that it hides its title.
 */
export type Placed = { event: CalEvent; col: number; cols: number; over: boolean; covered: boolean };

/** A lesson shows its title in this many minutes, before an event drawn over it. */
const TITLE_MINUTES = 25;

/**
 * Side-by-side layout for overlapping timed events: each cluster of mutually
 * overlapping events is split into columns. Lessons go first, so an added
 * test or event sits next to the lesson it overlaps rather than replacing it.
 */
export function layoutDay(events: CalEvent[]): Placed[] {
  const timed = events
    .filter((e) => !e.allDay)
    .sort(
      (a, b) =>
        a.startMin - b.startMin ||
        Number(b.kind === "lezione") - Number(a.kind === "lezione") ||
        b.endMin - b.startMin - (a.endMin - a.startMin) ||
        a.id.localeCompare(b.id),
    );
  const out: Placed[] = [];
  let cluster: { event: CalEvent; col: number }[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = colEnds.length;
    const over = cols === 2 && cluster.every((c) => (c.col === 0) === (c.event.kind === "lezione"));
    for (const c of cluster) {
      const covered =
        over && c.col === 0 && cluster.some((o) => o.col === 1 && o.event.startMin < c.event.startMin + TITLE_MINUTES && o.event.endMin > c.event.startMin);
      out.push({ ...c, cols, over, covered });
    }
    cluster = [];
    colEnds = [];
  };
  for (const ev of timed) {
    const end = Math.max(ev.endMin, ev.startMin + 15);
    if (ev.startMin >= clusterEnd && cluster.length) flush();
    let col = colEnds.findIndex((e) => e <= ev.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(end);
    } else colEnds[col] = end;
    cluster.push({ event: ev, col });
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (cluster.length) flush();
  return out;
}

export type TaskRef = Task & { eventId: string; eventTitle: string; eventDate: DateStr };
export type SessionRef = Allocation & {
  eventId: string;
  eventTitle: string;
  date: DateStr;
  start: TimeStr | null;
  end: TimeStr | null;
  past: boolean;
};
export type TaskProgress = TaskRef & {
  sessions: SessionRef[];
  planned: number;
  doneHours: number;
  remaining: number;
  /** Effective deadline: the task's own, else the day of its event. */
  dueDate: DateStr;
  complete: boolean;
};

export function collectTasks(events: CalEvent[], now: Date = new Date()): TaskProgress[] {
  const tasks = new Map<string, TaskRef>();
  const sessions = new Map<string, SessionRef[]>();
  for (const e of events) {
    for (const t of e.meta?.tasks ?? []) {
      if (!tasks.has(t.id)) tasks.set(t.id, { ...t, eventId: e.id, eventTitle: e.title, eventDate: e.date });
    }
    for (const a of e.meta?.allocations ?? []) {
      const list = sessions.get(a.taskId) ?? [];
      list.push({ ...a, eventId: e.id, eventTitle: e.title, date: e.date, start: e.start, end: e.end, past: isPast(e, now) });
      sessions.set(a.taskId, list);
    }
  }
  return [...tasks.values()].map((t) => {
    const s = (sessions.get(t.id) ?? []).sort((a, b) => (a.date + (a.start ?? "")).localeCompare(b.date + (b.start ?? "")));
    const planned = s.reduce((n, x) => n + x.hours, 0);
    const doneHours = s.filter((x) => x.done).reduce((n, x) => n + x.hours, 0);
    const remaining = Math.max(0, Math.round((t.hours - planned) * 100) / 100);
    return {
      ...t,
      sessions: s,
      planned,
      doneHours,
      remaining,
      dueDate: t.due ?? t.eventDate,
      complete: !!t.done || (t.hours > 0 && doneHours >= t.hours),
    };
  });
}

/** A task's hours in a few words: "30 min di 2 h fatti · 1 h da pianificare". */
export function describeHours(t: Pick<TaskProgress, "hours" | "doneHours" | "planned" | "remaining">): string {
  const done = t.doneHours > 0 ? `${formatHours(t.doneHours)} di ${formatHours(t.hours)} fatti` : formatHours(t.hours);
  if (t.remaining <= 0) return `${done} · tutto pianificato`;
  return `${done} · ${t.planned > 0 ? `${formatHours(t.remaining)} ` : ""}da pianificare`;
}

/** Open tasks as an agenda: overdue first, then one group per due day. */
export function tasksByDay(tasks: TaskProgress[], today: DateStr): { day: DateStr | "late"; tasks: TaskProgress[] }[] {
  const groups = new Map<DateStr | "late", TaskProgress[]>();
  const sorted = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.subject ?? "").localeCompare(b.subject ?? "", "it"));
  for (const t of sorted) {
    const key = t.dueDate < today ? "late" : t.dueDate;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups].map(([day, list]) => ({ day, tasks: list }));
}

/**
 * Event titles the app writes start in lower case, like the rest of a school
 * calendar ("verifica di storia", "compiti: esercizi"). An acronym stays ("PCTO").
 */
export function lowerFirst(title: string): string {
  const t = title.trim();
  const word = t.match(/^\p{L}+/u)?.[0] ?? "";
  if (word.length > 1 && word === word.toLocaleUpperCase("it")) return t;
  return t.charAt(0).toLocaleLowerCase("it") + t.slice(1);
}

/** Subject names seen in the calendar: lesson titles and stored subjects. */
export function subjectsFrom(events: CalEvent[]): string[] {
  const seen = new Map<string, string>();
  for (const e of events) {
    const names = [e.meta?.subject, ...(e.meta?.tasks ?? []).map((t) => t.subject), e.kind === "lezione" ? e.title : undefined];
    for (const n of names) {
      const v = n?.trim();
      if (v && v.length <= 40 && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "it"));
}

/** Lower case, accents and extra spaces gone: "Scienze Motorie " → "scienze motorie". */
export function subjectKey(subject: string): string {
  return subject.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** The subject a timed event is about: the one stored on it, or a lesson's title. */
export function eventSubject(e: CalEvent): string | undefined {
  return e.meta?.subject ?? (e.kind === "lezione" ? e.title : undefined);
}

/**
 * Where a day's tasks go in its time grid: inside the event they were written
 * on when that is a timed event of the day, else inside the day's first lesson
 * of their subject (or another event of that subject); the rest go above it.
 */
export function placeTasks<T extends Pick<TaskProgress, "eventId" | "subject">>(events: CalEvent[], tasks: T[]): { byEvent: Map<string, T[]>; rest: T[] } {
  const timed = events.filter((e) => !e.allDay).sort((a, b) => a.startMin - b.startMin || a.id.localeCompare(b.id));
  const ids = new Set(timed.map((e) => e.id));
  // Lessons first; a test or a substitution of that subject when there is none.
  const bySubject = [...timed.filter((e) => e.kind === "lezione"), ...timed.filter((e) => e.kind !== "lezione")];
  const byEvent = new Map<string, T[]>();
  const rest: T[] = [];
  for (const t of tasks) {
    const key = t.subject ? subjectKey(t.subject) : "";
    const host = ids.has(t.eventId) ? t.eventId : key ? bySubject.find((e) => subjectKey(eventSubject(e) ?? "") === key)?.id : undefined;
    if (host) byEvent.set(host, [...(byEvent.get(host) ?? []), t]);
    else rest.push(t);
  }
  return { byEvent, rest };
}

/**
 * Start times (minutes from midnight, every `step`) between `from` and `to`
 * where `minutes` fit without touching any busy interval.
 */
export function freeStarts(busy: [number, number][], from: number, to: number, minutes: number, step = 30): number[] {
  const out: number[] = [];
  const first = Math.ceil(from / step) * step;
  for (let s = first; s + minutes <= to; s += step) {
    if (!busy.some(([a, b]) => s < b && s + minutes > a)) out.push(s);
  }
  return out;
}
