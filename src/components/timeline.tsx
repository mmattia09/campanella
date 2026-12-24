"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Circle, CircleHelp, ListChecks, X } from "lucide-react";
import { eventColor, textOn } from "@/lib/colors";
import { layoutDay, needsOutcome, onDay, placeTasks, type CalEvent, type TaskProgress } from "@/lib/event-model";
import type { DaySchedule } from "@/lib/schedule";
import { EventLink } from "./event-link";
import { TaskChip, useTaskToggle } from "./task-row";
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

/** A task inside its lesson: the circle marks it done, the title opens it. */
function BlockTask({ task: t, more = 0, eventId }: { task: TaskProgress; more?: number; eventId: string }) {
  const { complete, toggle, pending, error } = useTaskToggle(t);
  return (
    <li className="flex min-w-0 items-center rounded-[5px] bg-surface/80 text-text">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={complete}
        aria-label={complete ? `Segna «${t.title}» come da fare` : `Segna «${t.title}» come fatto`}
        title={error ?? undefined}
        className="shrink-0 py-0.5 pl-1 pr-0.5 pointer-coarse:py-1.5 pointer-coarse:pl-2.5 pointer-coarse:pr-2"
      >
        {complete ? (
          <CheckCircle2 className="size-3 animate-[pop_250ms_ease-out] text-ok lg:size-3.5 pointer-coarse:size-4" />
        ) : (
          <Circle className={`size-3 lg:size-3.5 pointer-coarse:size-4 ${error ? "text-danger" : "text-muted hover:text-ok"}`} />
        )}
      </button>
      <Link href={`/compiti/${encodeURIComponent(t.id)}`} className={`min-w-0 flex-1 truncate py-0.5 pr-1 font-medium hover:underline ${complete ? "text-muted line-through" : ""}`}>
        {t.title}
      </Link>
      {more > 0 && (
        <EventLink id={eventId} className="mr-0.5 shrink-0 rounded-full bg-surface-2 px-1 text-[10px] font-semibold hover:bg-border" aria-label={`Altri ${more} compiti`}>
          +{more}
        </EventLink>
      )}
    </li>
  );
}

/**
 * The tasks of a lesson, as many as its height holds; the rest fold into a
 * "+N" on the last one, which opens the lesson (its page lists them all). When not even one
 * fits (or the block is too narrow), a badge on the corner says how many
 * there are.
 */
function BlockTasks({ tasks: all, eventId, covered }: { tasks: TaskProgress[]; eventId: string; covered: boolean }) {
  // What is still to do comes first.
  const tasks = [...all].sort((a, b) => Number(a.complete) - Number(b.complete));
  const list = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState(tasks.length);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const row = (el.firstElementChild as HTMLElement | null)?.offsetHeight || 16;
      // Rows are `row` high with a 2px gap. In a column too narrow to read a
      // title (a phone's week) the corner badge says it better.
      setFit(el.clientWidth < 72 ? 0 : Math.max(0, Math.floor((el.clientHeight + 2) / (row + 2))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tasks.length]);
  const shown = tasks.slice(0, fit);
  const hidden = tasks.length - shown.length;
  return (
    <>
      <ul ref={list} className="relative z-10 mt-0.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
        {shown.map((t, i) => (
          <BlockTask key={t.id} task={t} eventId={eventId} more={i === shown.length - 1 ? hidden : 0} />
        ))}
      </ul>
      {fit === 0 && (
        <EventLink
          id={eventId}
          className={`absolute z-10 inline-flex items-center gap-0.5 rounded-full bg-surface/90 text-[10px] font-semibold text-text ${
            covered ? "bottom-0.5 left-0 md:left-1 md:px-1" : "bottom-0.5 left-1 px-1"
          }`}
          aria-label={`${tasks.length} compiti`}
        >
          <ListChecks className="size-3" />
          <span className={covered ? "max-md:hidden" : ""}>{tasks.length}</span>
        </EventLink>
      )}
    </>
  );
}

function EventBlock({
  e,
  color,
  compact,
  ask,
  minutes,
  tasks,
  over,
  covered,
}: {
  e: CalEvent;
  color: string;
  compact: boolean;
  ask: boolean;
  minutes: number;
  tasks?: TaskProgress[];
  /** In a phone's week: drawn over a lesson, or a lesson whose title is under one (see `Placed`). */
  over: boolean;
  covered: boolean;
}) {
  const lesson = e.kind === "lezione" || e.kind === "pausa" || e.kind === "altro";
  const cancelled = e.meta?.outcome?.status === "no";
  const sessionsDone = e.meta?.allocations?.length && e.meta.allocations.every((a) => a.done);
  const withTasks = !!tasks?.length;
  // Only as many lines as the block's height holds: under 40 minutes the
  // title alone, under an hour one line of title and the time (or, in the
  // week view, two of title). Otherwise a line is cut through the middle.
  // With tasks inside, the title keeps one line and they get the rest.
  const short = minutes < 40;
  const medium = !short && minutes < 60;
  const clamp =
    withTasks || short || (medium && !compact) ? "line-clamp-1" : compact ? (medium ? "line-clamp-2" : "line-clamp-3 lg:line-clamp-2") : "line-clamp-2";
  // The grid's hours already say when: a short block with tasks keeps the room for them.
  const showTime = !short && !(medium && compact) && !(withTasks && (compact || minutes < 90));
  return (
    // The link covers the block; the tasks sit above it with their own.
    <div
      className={`relative flex h-full animate-[fade-in_250ms_ease-out] flex-col overflow-hidden rounded-lg border-l-[3px] px-1.5 ${short ? "py-0.5" : "py-1"} text-left leading-tight transition-[filter] hover:brightness-95 dark:hover:brightness-110 ${compact ? "text-[10px] md:text-xs" : "text-[13px]"}`}
      style={{
        borderColor: color,
        background: lesson ? `color-mix(in srgb, ${color} 14%, var(--surface))` : color,
        color: lesson ? "var(--text)" : textOn(color),
      }}
    >
      <EventLink id={e.id} className="absolute inset-0 rounded-lg active:bg-black/5" aria-label={e.title} />
      <span className={`pointer-events-none relative flex items-start gap-1 font-semibold ${cancelled ? "line-through opacity-70" : ""}`}>
        <span className={`${clamp} ${compact ? "break-words hyphens-auto" : ""} ${covered ? "max-md:hidden" : ""}`}>
          {/* The colour says it is a test: in a narrow column the subject is what there is room for. */}
          {over && !lesson && e.meta?.subject ? (
            <>
              <span className="md:hidden">{e.meta.subject}</span>
              <span className="max-md:hidden">{e.title}</span>
            </>
          ) : (
            e.title
          )}
        </span>
        {!compact && <Outcome e={e} />}
        {!compact && sessionsDone ? <Check className="size-3.5 shrink-0" strokeWidth={3} /> : null}
      </span>
      {e.start && showTime && (
        <span className={`pointer-events-none relative opacity-80 ${compact ? "hidden md:block" : ""}`}>
          {e.start}–{e.end}
        </span>
      )}
      {withTasks && <BlockTasks tasks={tasks} eventId={e.id} covered={covered} />}
      {ask && compact && <CircleHelp aria-label="È successo?" className="pointer-events-none absolute bottom-0.5 right-0.5 size-3.5 rounded-full bg-white/90 text-black" />}
      {ask && !compact && (
        <span className="pointer-events-none relative mt-auto inline-flex w-fit items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-black">
          <CircleHelp className="size-3" /> È successo?
        </span>
      )}
    </div>
  );
}

/**
 * `tasks`: tasks due that day. Each goes inside its lesson (see `placeTasks`),
 * the others above the grid with their circle. `label` replaces the weekday
 * in the column's heading ("Oggi").
 */
type Column = { date: DateStr; events: CalEvent[]; schedule: DaySchedule; tasks?: TaskProgress[]; label?: string };

/** Task chips a week column shows above the grid before folding the rest into "+N". */
const WEEK_TASKS = 3;

/**
 * Vertical time grid for one or more days, in its own card. School periods
 * are shaded with their number; events overlapping each other (a test over a
 * lesson) are laid out side by side.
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
  /** On tablets and desktop, stretch the day to the window's height (the calendar page). */
  fill?: boolean;
}) {
  const now = useNow();
  // Breaks (ricreazione) are the gaps between periods already: drawing a
  // 10-minute block only squeezes its text. Events across midnight show each
  // day's part on that day.
  const columns = all.map((c) => {
    const events = c.events.filter((e) => e.kind !== "pausa").map((e) => onDay(e, c.date));
    return { ...c, events, placed: placeTasks(events, c.tasks ?? []) };
  });
  const { from, to } = range(columns);
  // Pixels per minute, as a CSS variable so the week view can grow on desktop.
  const px = (minutes: number, minus = 0) => `calc(${minutes} * var(--ppm)${minus ? ` - ${minus}px` : ""})`;
  const height = px(to - from);
  const hours: number[] = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  const multi = columns.length > 1;

  return (
    <div
      className={`card overflow-clip ${compact ? "[--ppm:0.8px]" : "[--ppm:1.15px]"} ${
        fill ? "md:[--ppm:max(1.1px,calc((100dvh_-_21rem)/var(--range)))] lg:[--ppm:max(0.9px,calc((100dvh_-_15.5rem)/var(--range)))]" : compact ? "md:[--ppm:1.1px]" : ""
      }`}
      style={{ "--range": to - from } as React.CSSProperties}
    >
      {multi && (
        // The days' band runs the card's whole width, over the hours' column too.
        <div className="sticky top-0 z-20 flex gap-1 border-b border-border bg-bg/95 px-2 py-1.5 backdrop-blur lg:px-3">
          <div className="w-9 shrink-0" />
          {columns.map((c) => {
            const isToday = now?.date === c.date;
            return (
              <Link
                key={c.date}
                href={`/calendario?vista=giorno&data=${c.date}`}
                className="group flex flex-1 flex-col items-center rounded-lg py-0.5 transition-colors hover:bg-surface-2"
              >
                <span className={`block text-[11px] font-medium uppercase tracking-wide ${isToday ? "text-accent" : "text-muted"}`}>
                  {c.label ?? WEEKDAYS_SHORT[weekdayOf(c.date) - 1]}
                </span>
                <span
                  className={`flex size-7 items-center justify-center rounded-full text-sm font-semibold transition-colors ${isToday ? "bg-accent text-accent-text" : "group-hover:bg-surface"}`}
                >
                  {Number(c.date.slice(8))}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <div className="p-2 lg:p-3">
        {columns.some((c) => c.events.some((e) => e.allDay && e.kind !== "compito") || c.placed.rest.length) && (
          <div className="mb-2 ml-9 flex gap-1">
            {columns.map((c) => {
              const rest = c.placed.rest;
              return (
                <div key={c.date} className="flex min-w-0 flex-1 flex-col gap-1">
                  {c.events
                    // A task's own all-day event is shown as its task, below.
                    .filter((e) => e.allDay && e.kind !== "compito")
                    .map((e) => {
                      const color = eventColor(e, calendarColor);
                      return (
                        <EventLink
                          key={e.id}
                          id={e.id}
                          className={`truncate rounded-md px-1.5 py-1 font-medium text-white ${compact ? "text-[10px] md:text-xs" : "text-[13px]"} ${e.meta?.tasks?.length && e.meta.tasks.every((t) => t.done) ? "line-through opacity-60" : ""}`}
                          style={{ background: color, color: textOn(color) }}
                        >
                          {e.title}
                        </EventLink>
                      );
                    })}
                  {(compact ? rest.slice(0, WEEK_TASKS) : rest).map((t) => (
                    <TaskChip key={t.id} task={t} compact={compact} />
                  ))}
                  {compact && rest.length > WEEK_TASKS && (
                    <Link href={`/calendario?vista=giorno&data=${c.date}`} className="px-1 text-[10px] font-medium text-muted md:text-xs">
                      +{rest.length - WEEK_TASKS} compiti
                    </Link>
                  )}
                </div>
              );
            })}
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
                        className="absolute inset-x-0 rounded-md bg-school transition-colors hover:bg-surface-2"
                        style={{ top: `calc(${px(start)} + 1px)`, height: px(len, 2) }}
                      >
                        <span className="absolute right-1 top-0.5 text-[10px] font-semibold text-muted/80">{i + 1}ª</span>
                      </Link>
                    );
                  })}
                  {placed.map(({ event: e, col, cols, over, covered }) => {
                    const minutes = Math.min(e.endMin, to) - Math.max(e.startMin, from);
                    const top = px(Math.max(e.startMin, from) - from);
                    const h = `max(18px, ${px(minutes, 2)})`;
                    // Side by side; in a phone's week, too narrow for that, an added
                    // event lies over its lesson, which shows as a strip on its left.
                    const stack = compact && over;
                    const [left, width] = [`${(col / cols) * 100}%`, `${100 / cols}%`];
                    const [phoneLeft, phoneWidth] = stack ? (col === 0 ? ["0%", "100%"] : ["24%", "76%"]) : [left, width];
                    return (
                      <div
                        key={e.id}
                        className="absolute left-(--pl) w-(--pw) p-px md:left-(--l) md:w-(--w)"
                        style={{ top, height: h, "--l": left, "--w": width, "--pl": phoneLeft, "--pw": phoneWidth } as React.CSSProperties}
                      >
                        <EventBlock
                          e={e}
                          color={eventColor(e, calendarColor)}
                          compact={compact || cols > 2}
                          ask={needsOutcome(e)}
                          minutes={minutes}
                          tasks={c.placed.byEvent.get(e.id)}
                          over={stack}
                          covered={compact && covered}
                        />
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
    </div>
  );
}
