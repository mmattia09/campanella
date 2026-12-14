import "server-only";
import { kvGet, kvSet } from "./db";
import { DEFAULT_COLORS, type ColorRoles } from "./colors";
import { defaultSchedule, type Schedule } from "./schedule";
import { ScheduleSchema } from "./schedule-schema";

export type CalendarChoice = { id: string; name: string; color?: string | null };

export function getCalendar(): CalendarChoice | null {
  return kvGet<CalendarChoice>("calendar");
}

export function setCalendar(c: CalendarChoice) {
  kvSet("calendar", c);
}

export function getSchedule(): Schedule {
  const parsed = ScheduleSchema.safeParse(kvGet("schedule"));
  return parsed.success ? parsed.data : defaultSchedule();
}

export function hasSchedule(): boolean {
  return ScheduleSchema.safeParse(kvGet("schedule")).success;
}

export function setSchedule(s: Schedule) {
  kvSet("schedule", ScheduleSchema.parse(s));
}

export function getColors(): ColorRoles {
  return { ...DEFAULT_COLORS, ...(kvGet<Partial<ColorRoles>>("colors") ?? {}) };
}

export function setColors(c: ColorRoles) {
  kvSet("colors", c);
}
