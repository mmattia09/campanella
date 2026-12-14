"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, CircleHelp, X } from "lucide-react";
import { eventColor, textOn } from "@/lib/colors";
import { layoutDay, needsOutcome, onDay, type CalEvent, type TaskProgress } from "@/lib/event-model";
import type { DaySchedule } from "@/lib/schedule";
import { TaskChip } from "./task-row";
import { formatDateShort, nowMinutesRome, todayRome, toMinutes, WEEKDAYS_SHORT, weekdayOf, type DateStr } from "@/lib/time";

function range(days: { events: CalEvent[]; schedule: DaySchedule }[]) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const { events, schedule } of days) {
    if (schedule.enabled && schedule.periods.length) {
      lo = Math.min(lo, toMinutes(schedule.entry ?? schedule.periods[0].start));
      hi = Math.max(hi, toMinutes(schedule.exit ?? schedule.periods.at(-1)!.end));
    }
    for (const e of events) {
      if (e.allDay) continue;
      lo = Math.min(lo, e.startMin);
      hi = Math.max(hi, e.endMin);
    }
  }
  if (!Number.isFinite(lo)) {
    lo = 8 * 60;
    hi = 14 * 60;
  }
  return { from: Math.floor(lo / 60) * 60, to: Math.min(24 * 60, Math.ceil(hi / 60) * 60) };
}

function useNow() {
  const [now, setNow] = useState<{ date: DateStr; min: number } | null>(null);
  useEffect(() => {
    const tick = () => setNow({ date: todayRome(), min: nowMinutesRome() });
    tick();
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Outcome({ e }: { e: CalEvent }) {
  const o = e.meta?.outcome?.status;
  if (o === "si") return <Check className="size-3.5 shrink-0" strokeWidth={3} />;
  if (o === "no") return <X className="size-3.5 shrink-0" strokeWidth={3} />;
  return null;
}

function EventBlock({ e, color, compact, ask, minutes }: { e: CalEvent; color: string; compact: boolean; ask: boolean; minutes: number }) {
  const lesson = e.kind === "lezione" || e.kind === "pausa" || e.kind === "altro";
  const cancelled = e.meta?.outcome?.status === "no";
  const sessionsDone = e.meta?.allocations?.length && e.meta.allocations.every((a) => a.done);
  // Only as many lines as the block's height holds: under 40 minutes the
  // title alone, under an hour one line of title and the time (or, in the
  // week view, two of title). Otherwise a line is cut through the middle.
  const short = minutes < 40;
  const medium = !short && minutes < 60;
  const clamp = short || (medium && !compact) ? "line-clamp-1" : compact ? (medium ? "line-clamp-2" : "line-clamp-3 lg:line-clamp-2") : "line-clamp-2";
  const showTime = !short && !(medium && compact);
  return (
    <Link
      href={`/evento/${encodeURIComponent(e.id)}`}
      className={`flex h-full flex-col overflow-hidden rounded-lg border-l-[3px] px-1.5 ${short ? "py-0.5" : "py-1"} text-left leading-tight active:opacity-70 ${compact ? "text-[10px] lg:text-xs" : "text-[13px]"} hover:brightness-95`}
      style={{
        borderColor: color,
        background: lesson ? `color-mix(in srgb, ${color} 14%, var(--surface))` : color,
        color: lesson ? "var(--text)" : textOn(color),
      }}
    >
      <span className={`flex items-start gap-1 font-semibold ${cancelled ? "line-through opacity-70" : ""}`}>
        <span className={`${clamp} ${compact ? "break-words hyphens-auto" : ""}`}>{e.title}</span>
        {!compact && <Outcome e={e} />}
        {!compact && sessionsDone ? <Check className="size-3.5 shrink-0" strokeWidth={3} /> : null}
      </span>
      {e.start && showTime && (
        <span className={`opacity-80 ${compact ? "hidden lg:block" : ""}`}>
          {e.start}–{e.end}
        </span>
      )}
      {ask && (
        <span className="mt-auto inline-flex w-fit items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-black">
          <CircleHelp className="size-3" />
          {compact ? "?" : "È successo?"}
        </span>
      )}
    </Link>
  );
}

/** `tasks`: tasks due that day, shown above the grid with their circle. */
type Column = { date: DateStr; events: CalEvent[]; schedule: DaySchedule; tasks?: TaskProgress[] };

/** Task chips a week column shows before folding the rest into "+N". */
const WEEK_TASKS = 3;

/**
 * Vertical time grid for one or more days. School periods are shaded with
 * their number; events overlapping each other (a test over a lesson) are laid
 * out side by side.
 */
export function TimeGrid({
  columns: all,
  calendarColor,
  compact = false,
  fill = false,
}: {
  columns: Column[];
  calendarColor: string;
  compact?: boolean;
  /** On desktop, stretch the day to the window's height (the calendar page). */
  fill?: boolean;
}) {
  const now = useNow();
  // Breaks (ricreazione) are the gaps between periods already: drawing a
  // 10-minute block only squeezes its text. Events across midnight show each
  // day's part on that day.
  const columns = all.map((c) => ({ ...c, events: c.events.filter((e) => e.kind !== "pausa").map((e) => onDay(e, c.date)) }));
  const { from, to } = range(columns);
  // Pixels per minute, as a CSS variable so the week view can grow on desktop.
  const px = (minutes: number, minus = 0) => `calc(${minutes} * var(--ppm)${minus ? ` - ${minus}px` : ""})`;
  const height = px(to - from);
  const hours: number[] = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  const multi = columns.length > 1;

  return (
    <div
      className={`${compact ? "[--ppm:0.8px]" : "[--ppm:1.15px]"} ${
        fill ? "lg:[--ppm:max(0.9px,calc((100dvh_-_15rem)/var(--range)))]" : compact ? "lg:[--ppm:1.1px]" : ""
      }`}
      style={{ "--range": to - from } as React.CSSProperties}
    >
      {multi && (
        <div className="sticky top-0 z-10 ml-9 flex bg-bg/95 pb-1 backdrop-blur">
          {columns.map((c) => {
            const isToday = now?.date === c.date;
            return (
              <Link key={c.date} href={`/calendario?vista=giorno&data=${c.date}`} className="flex-1 text-center">
                <span className="block text-[11px] uppercase text-muted">{WEEKDAYS_SHORT[weekdayOf(c.date) - 1]}</span>
                <span
                  className={`mx-auto flex size-7 items-center justify-center rounded-full text-sm font-semibold ${isToday ? "bg-accent text-accent-text" : ""}`}
                >
                  {Number(c.date.slice(8))}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {columns.some((c) => c.events.some((e) => e.allDay && e.kind !== "compito") || c.tasks?.length) && (
        <div className="mb-2 ml-9 flex gap-1">
          {columns.map((c) => (
            <div key={c.date} className="flex min-w-0 flex-1 flex-col gap-1">
              {c.events
                // A task's own all-day event is shown as its task, below.
                .filter((e) => e.allDay && e.kind !== "compito")
                .map((e) => {
                  const color = eventColor(e, calendarColor);
                  return (
                    <Link
                      key={e.id}
                      href={`/evento/${encodeURIComponent(e.id)}`}
                      className={`truncate rounded-md px-1.5 py-1 font-medium text-white ${compact ? "text-[10px]" : "text-[13px]"} ${e.meta?.tasks?.length && e.meta.tasks.every((t) => t.done) ? "line-through opacity-60" : ""}`}
                      style={{ background: color, color: textOn(color) }}
                    >
                      {e.title}
                    </Link>
                  );
                })}
              {(compact ? c.tasks?.slice(0, WEEK_TASKS) : c.tasks)?.map((t) => <TaskChip key={t.id} task={t} compact={compact} />)}
              {compact && (c.tasks?.length ?? 0) > WEEK_TASKS && (
                <Link href={`/calendario?vista=giorno&data=${c.date}`} className="px-1 text-[10px] font-medium text-muted lg:text-xs">
                  +{c.tasks!.length - WEEK_TASKS} compiti
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="relative flex" style={{ height }}>
        {/* hour labels */}
        <div className="relative w-9 shrink-0">
          {hours.map((h) => (
            <span key={h} className="absolute -translate-y-1/2 text-[10px] tabular-nums text-muted" style={{ top: px(h - from) }}>
              {String(h / 60).padStart(2, "0")}:00
            </span>
          ))}
        </div>

        <div className="relative flex flex-1 gap-1">
          {/* hour lines */}
          {hours.map((h) => (
            <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: px(h - from) }} />
          ))}

          {columns.map((c) => {
            const placed = layoutDay(c.events);
            const periods = c.schedule.enabled ? c.schedule.periods : [];
            return (
              <div key={c.date} className="relative flex-1">
                {periods.map((p, i) => {
                  const start = toMinutes(p.start) - from;
                  const len = toMinutes(p.end) - toMinutes(p.start);
                  return (
                    <Link
                      key={i}
                      href={`/aggiungi?data=${c.date}&ore=${i + 1}`}
                      // Dozens of these per week, all the same page: don't prefetch each one.
                      prefetch={false}
                      aria-label={`Aggiungi alla ${i + 1}ª ora di ${formatDateShort(c.date)}`}
                      className="absolute inset-x-0 rounded-md bg-school"
                      style={{ top: `calc(${px(start)} + 1px)`, height: px(len, 2) }}
                    >
                      <span className="absolute right-1 top-0.5 text-[10px] font-semibold text-muted/80">{i + 1}ª</span>
                    </Link>
                  );
                })}
                {placed.map(({ event: e, col, cols }) => {
                  const minutes = Math.min(e.endMin, to) - Math.max(e.startMin, from);
                  const top = px(Math.max(e.startMin, from) - from);
                  const h = `max(18px, ${px(minutes, 2)})`;
                  return (
                    <div
                      key={e.id}
                      className="absolute p-px"
                      style={{ top, height: h, left: `${(col / cols) * 100}%`, width: `${100 / cols}%` }}
                    >
                      <EventBlock e={e} color={eventColor(e, calendarColor)} compact={compact || cols > 2} ask={needsOutcome(e)} minutes={minutes} />
                    </div>
                  );
                })}
                {now && now.date === c.date && now.min >= from && now.min <= to && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: px(now.min - from) }}>
                    <span className="-ml-1 size-2 rounded-full bg-accent" />
                    <span className="h-0.5 flex-1 bg-accent" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
