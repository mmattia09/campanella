/** Validation of the timetable (see schedule.ts), for the server. */
import { z } from "zod";
import type { DaySchedule, Period, Schedule } from "./schedule";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PeriodSchema: z.ZodType<Period> = z.object({ start: time, end: time });
export const DayScheduleSchema: z.ZodType<DaySchedule> = z.object({
  enabled: z.boolean(),
  entry: time.optional(),
  exit: time.optional(),
  periods: z.array(PeriodSchema).max(15),
});
/** Index 0 = Monday … 6 = Sunday. */
export const ScheduleSchema: z.ZodType<Schedule> = z.array(DayScheduleSchema).length(7);
