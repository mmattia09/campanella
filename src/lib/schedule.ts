/**
 * The school timetable's *shape*: per weekday, entry/exit and the time slots
 * of each "ora". Subjects are not stored here — they are the lesson events in
 * the calendar.
 */
import { z } from "zod";
import { fromMinutes, toMinutes, type TimeStr } from "./time";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PeriodSchema = z.object({ start: time, end: time });
export const DayScheduleSchema = z.object({
  enabled: z.boolean(),
  entry: time.optional(),
  exit: time.optional(),
  periods: z.array(PeriodSchema).max(15),
});
/** Index 0 = Monday … 6 = Sunday. */
export const ScheduleSchema = z.array(DayScheduleSchema).length(7);

export type Period = z.infer<typeof PeriodSchema>;
export type DaySchedule = z.infer<typeof DayScheduleSchema>;
export type Schedule = z.infer<typeof ScheduleSchema>;

function hourly(start: string, count: number): Period[] {
  const s = toMinutes(start);
  return Array.from({ length: count }, (_, i) => ({ start: fromMinutes(s + i * 60), end: fromMinutes(s + (i + 1) * 60) }));
}

export function defaultSchedule(): Schedule {
  const weekday: DaySchedule = { enabled: true, periods: hourly("08:00", 6) };
  return [
    weekday,
    weekday,
    weekday,
    weekday,
    weekday,
    { enabled: false, periods: hourly("08:00", 5) },
    { enabled: false, periods: [] },
  ].map((d) => ({ ...d, periods: d.periods.map((p) => ({ ...p })) }));
}

export function dayOf(schedule: Schedule, weekday: number): DaySchedule {
  return schedule[weekday - 1];
}

export function entryOf(day: DaySchedule): TimeStr | null {
  return day.entry ?? day.periods[0]?.start ?? null;
}

export function exitOf(day: DaySchedule): TimeStr | null {
  return day.exit ?? day.periods.at(-1)?.end ?? null;
}

/** Validation messages for a day, in Italian. Empty means valid. */
export function validateDay(day: DaySchedule): string[] {
  const errors: string[] = [];
  day.periods.forEach((p, i) => {
    if (toMinutes(p.end) <= toMinutes(p.start)) errors.push(`${i + 1}ª ora: la fine deve venire dopo l'inizio.`);
    const prev = day.periods[i - 1];
    if (prev && toMinutes(p.start) < toMinutes(prev.end)) errors.push(`${i + 1}ª ora: si sovrappone alla precedente.`);
  });
  return errors;
}

/** Slot covering periods `from`..`to` (1-based, inclusive). */
export function periodsRange(day: DaySchedule, from: number, to: number): { start: TimeStr; end: TimeStr } | null {
  const a = day.periods[from - 1];
  const b = day.periods[to - 1];
  if (!a || !b || to < from) return null;
  return { start: a.start, end: b.end };
}

/** 1-based periods overlapped by [start, end) minutes. */
export function periodsCovered(day: DaySchedule, startMin: number, endMin: number): number[] {
  const out: number[] = [];
  day.periods.forEach((p, i) => {
    if (toMinutes(p.start) < endMin && toMinutes(p.end) > startMin) out.push(i + 1);
  });
  return out;
}

export type LessonSample = { weekday: number; start: number; end: number };

/**
 * Propose a timetable from lesson events: for each weekday, the distinct
 * boundaries of the lessons seen become the periods. A lesson longer than
 * ~1h40 is split where lessons on other days start or end, or else into
 * hour-long slots, which covers the common "Matematica 8:00–10:00" double lesson.
 */
export function inferSchedule(samples: LessonSample[], base: Schedule = defaultSchedule()): Schedule {
  // Boundaries seen on any day: a double lesson on Monday usually splits where
  // single lessons end on the other days (07:40–09:25 → 08:35).
  const everywhere = [...new Set(samples.flatMap((l) => [l.start, l.end]))].sort((a, b) => a - b);
  return base.map((day, i) => {
    const wd = i + 1;
    const lessons = samples.filter((s) => s.weekday === wd && s.end > s.start);
    if (lessons.length === 0) return { ...day, enabled: i < 5 ? day.enabled : false, periods: i < 5 ? day.periods : [] };
    const bounds = new Set<number>();
    for (const l of lessons) {
      bounds.add(l.start);
      bounds.add(l.end);
    }
    const sorted = [...bounds].sort((a, b) => a - b);
    const periods: Period[] = [];
    for (let k = 0; k < sorted.length - 1; k++) {
      const s = sorted[k];
      const e = sorted[k + 1];
      // Only slots some lesson actually covers (skips gaps such as a lunch break).
      if (!lessons.some((l) => l.start <= s && l.end >= e)) continue;
      const len = e - s;
      const inner = everywhere.filter((b) => b >= s + 30 && b <= e - 30);
      if (len >= 100 && inner.length) {
        [s, ...inner, e].forEach((b, j, all) => {
          if (j > 0) periods.push({ start: fromMinutes(all[j - 1]), end: fromMinutes(b) });
        });
      } else if (len >= 100) {
        const n = Math.round(len / 60);
        const step = len / n;
        for (let j = 0; j < n; j++) periods.push({ start: fromMinutes(s + j * step), end: fromMinutes(s + (j + 1) * step) });
      } else if (len >= 20) {
        periods.push({ start: fromMinutes(s), end: fromMinutes(e) });
      }
    }
    return { enabled: periods.length > 0, periods: periods.slice(0, 15) };
  });
}
