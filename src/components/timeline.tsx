"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, CircleHelp, X } from "lucide-react";
import { colorHex } from "@/lib/colors";
import { layoutDay, needsOutcome, type CalEvent } from "@/lib/event-model";
import type { DaySchedule } from "@/lib/schedule";
import { formatDateShort, nowMinutesRome, todayRome, toMinutes, WEEKDAYS_SHORT, weekdayOf, type DateStr } from "@/lib/time";

const KIND_FALLBACK: Record<string, string> = {
  verifica: "#d50000",
  evento: "#039be5",
  sessione: "#33b679",
  blocco: "#33b679",
  compito: "#f6bf26",
  pausa: "#9e9e9e",
};

export function eventColor(e: CalEvent, calendarColor: string): string {
  return colorHex(e.colorId, KIND_FALLBACK[e.kind] ?? calendarColor);
}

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

function EventBlock({ e, color, compact, ask }: { e: CalEvent; color: string; compact: boolean; ask: boolean }) {
  const lesson = e.kind === "lezione" || e.kind === "pausa" || e.kind === "altro";
  const cancelled = e.meta?.outcome?.status === "no";
  const sessionsDone = e.meta?.allocations?.length && e.meta.allocations.every((a) => a.done);
  return (
    <Link
      href={`/evento/${encodeURIComponent(e.id)}`}
      className={`flex h-full flex-col overflow-hidden rounded-lg border-l-[3px] px-1.5 py-1 text-left leading-tight active:opacity-70 ${compact ? "text-[10px]" : "text-[13px]"}`}
      style={{
        borderColor: color,
        background: lesson ? `color-mix(in srgb, ${color} 14%, var(--surface))` : color,
        color: lesson ? "var(--text)" : "#fff",
      }}
    >
      <span className={`flex items-start gap-1 font-semibold ${cancelled ? "line-through opacity-70" : ""}`}>
        <span className={compact ? "line-clamp-3 break-words" : "line-clamp-2"}>{e.title}</span>
        {!compact && <Outcome e={e} />}
        {!compact && sessionsDone ? <Check className="size-3.5 shrink-0" strokeWidth={3} /> : null}
      </span>
      {!compact && e.start && (
        <span className="opacity-80">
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

type Column = { date: DateStr; events: CalEvent[]; schedule: DaySchedule };

/**
 * Vertical time grid for one or more days. School periods are shaded with
 * their number; events overlapping each other (a test over a lesson) are laid
 * out side by side.
 */
export function TimeGrid({ columns, calendarColor, compact = false }: { columns: Column[]; calendarColor: string; compact?: boolean }) {
  const now = useNow();
  const { from, to } = range(columns);
  const ppm = compact ? 0.8 : 1.15; // pixels per minute
  const height = (to - from) * ppm;
  const hours: number[] = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  const multi = columns.length > 1;

  return (
    <div>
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

      {columns.some((c) => c.events.some((e) => e.allDay)) && (
        <div className="mb-2 ml-9 flex gap-1">
          {columns.map((c) => (
            <div key={c.date} className="flex min-w-0 flex-1 flex-col gap-1">
              {c.events
                .filter((e) => e.allDay)
                .map((e) => {
                  const color = eventColor(e, calendarColor);
                  return (
                    <Link
                      key={e.id}
                      href={`/evento/${encodeURIComponent(e.id)}`}
                      className={`truncate rounded-md px-1.5 py-1 font-medium text-white ${compact ? "text-[10px]" : "text-[13px]"} ${e.meta?.tasks?.every((t) => t.done) ? "line-through opacity-60" : ""}`}
                      style={{ background: color }}
                    >
                      {e.title}
                    </Link>
                  );
                })}
            </div>
          ))}
        </div>
      )}

      <div className="relative flex" style={{ height }}>
        {/* hour labels */}
        <div className="relative w-9 shrink-0">
          {hours.map((h) => (
            <span key={h} className="absolute -translate-y-1/2 text-[10px] tabular-nums text-muted" style={{ top: (h - from) * ppm }}>
              {String(h / 60).padStart(2, "0")}:00
            </span>
          ))}
        </div>

        <div className="relative flex flex-1 gap-1">
          {/* hour lines */}
          {hours.map((h) => (
            <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: (h - from) * ppm }} />
          ))}

          {columns.map((c) => {
            const placed = layoutDay(c.events);
            const periods = c.schedule.enabled ? c.schedule.periods : [];
            return (
              <div key={c.date} className="relative flex-1">
                {periods.map((p, i) => {
                  const top = (toMinutes(p.start) - from) * ppm;
                  const h = (toMinutes(p.end) - toMinutes(p.start)) * ppm;
                  return (
                    <Link
                      key={i}
                      href={`/aggiungi?data=${c.date}&ore=${i + 1}`}
                      aria-label={`Aggiungi alla ${i + 1}ª ora di ${formatDateShort(c.date)}`}
                      className="absolute inset-x-0 rounded-md bg-school"
                      style={{ top: top + 1, height: h - 2 }}
                    >
                      <span className="absolute right-1 top-0.5 text-[10px] font-semibold text-muted/80">{i + 1}ª</span>
                    </Link>
                  );
                })}
                {placed.map(({ event: e, col, cols }) => {
                  const top = (Math.max(e.startMin, from) - from) * ppm;
                  const h = Math.max(18, (Math.min(e.endMin, to) - Math.max(e.startMin, from)) * ppm - 2);
                  return (
                    <div
                      key={e.id}
                      className="absolute p-px"
                      style={{ top, height: h, left: `${(col / cols) * 100}%`, width: `${100 / cols}%` }}
                    >
                      <EventBlock e={e} color={eventColor(e, calendarColor)} compact={compact || cols > 2} ask={needsOutcome(e)} />
                    </div>
                  );
                })}
                {now && now.date === c.date && now.min >= from && now.min <= to && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (now.min - from) * ppm }}>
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
