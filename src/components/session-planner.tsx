"use client";

import { useState } from "react";
import { CalendarCheck2, Minus, Plus } from "lucide-react";
import { planSession } from "@/app/actions";
import { freeStarts, type TaskProgress } from "@/lib/event-model";
import { dayOf, exitOf, type Schedule } from "@/lib/schedule";
import { addDays, diffDays, formatDateShort, formatHours, fromMinutes, nowMinutesRome, todayRome, toMinutes, WEEKDAYS_SHORT, weekdayOf, type DateStr } from "@/lib/time";
import { useDayEvents } from "./task-editor";
import { useAction } from "./use-action";
import { ErrorNote, Spinner, StepTitle } from "./ui";

type Choice = { kind: "time"; start: number } | { kind: "block"; id: string };

const DURATIONS = [0.5, 1, 1.5, 2];
/** Latest a session may end. */
const DAY_END = 22 * 60;
/** Sessions at least this long have room for their start on the strip. */
const LABEL_MINUTES = 60;

/**
 * Plan a session in three steps: the day (up to the deadline), how long, and
 * when, on a strip of that afternoon with what is already on and the free
 * times to pick from; or inside a homework block of that day.
 */
export function SessionPlanner({ task, schedule, token }: { task: TaskProgress; schedule: Schedule; token?: string }) {
  const { pending, error, reconnect, exec } = useAction();
  const today = todayRome();
  // Up to the day before the deadline; a week ahead once that has come.
  const lastDay = task.dueDate > today ? addDays(task.dueDate, -1) : addDays(today, 6);
  const span = Math.min(14, diffDays(today, lastDay) + 1);
  const days = Array.from({ length: span }, (_, i) => addDays(today, i));
  const [date, setDate] = useState<DateStr>(days[0]);
  const [hours, setHours] = useState(() => Math.min(2, Math.max(0.5, Math.round(task.remaining * 4) / 4)));
  const [choice, setChoice] = useState<Choice | null>(null);
  const { events, loading } = useDayEvents(date, token);

  const day = dayOf(schedule, weekdayOf(date));
  const exit = day.enabled && exitOf(day) ? toMinutes(exitOf(day)!) : null;
  const now = date === today ? Math.ceil(nowMinutesRome() / 15) * 15 : 0;
  // The strip: the afternoon after school (or from 9 on a free day), to 22.
  const from = Math.min(DAY_END - 120, Math.max(Math.floor((exit ?? 9 * 60) / 60) * 60, Math.floor(now / 60) * 60));
  const earliest = Math.max(from, exit != null ? exit + 30 : from, now);
  const timed = (events ?? []).filter((e) => !e.allDay && e.start && e.end);
  const busy: [number, number][] = [...(exit != null ? [[0, exit] as [number, number]] : []), ...timed.map((e) => [toMinutes(e.start!), toMinutes(e.end!)] as [number, number])];
  const minutes = Math.round(hours * 60);
  const starts = events ? freeStarts(busy, earliest, DAY_END, minutes) : [];
  const blocks = timed.filter((e) => e.block && toMinutes(e.end!) > from);

  const block = choice?.kind === "block" ? blocks.find((b) => b.id === choice.id) : undefined;
  const start = block ? null : choice?.kind === "time" ? choice.start : (starts[0] ?? null);
  const sessionDays = new Set(task.sessions.map((s) => s.date));

  function pickDay(d: DateStr) {
    setDate(d);
    setChoice(null);
  }

  /** A click on the strip: that time, to the quarter hour. */
  function pickOnStrip(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const at = from + ((e.clientX - box.left) / box.width) * (DAY_END - from);
    const snapped = Math.round((at - minutes / 2) / 15) * 15;
    setChoice({ kind: "time", start: Math.max(from, Math.min(DAY_END - minutes, snapped)) });
  }

  function add() {
    if (block) exec(() => planSession(task.id, { mode: "block", eventId: block.id, hours }, token));
    else if (start != null) exec(() => planSession(task.id, { mode: "new", date, start: fromMinutes(start), hours }, token));
  }

  const pct = (m: number) => `${((Math.max(from, Math.min(DAY_END, m)) - from) / (DAY_END - from)) * 100}%`;
  const ticks: number[] = [];
  for (let h = Math.ceil(from / 60) * 60; h <= DAY_END; h += 60) ticks.push(h);
  const durations = [...DURATIONS, ...(task.remaining > 0 && !DURATIONS.includes(task.remaining) && task.remaining <= 8 ? [task.remaining] : [])].sort((a, b) => a - b);

  return (
    <div className="space-y-5">
      {/* 1. day */}
      <div>
        <StepTitle n={1}>Giorno</StepTitle>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {days.map((d) => {
            const on = d === date;
            return (
              <button
                type="button"
                key={d}
                onClick={() => pickDay(d)}
                aria-pressed={on}
                className={`relative flex w-12 shrink-0 flex-col items-center rounded-xl border py-1.5 transition active:scale-95 ${
                  on ? "border-accent bg-accent text-accent-text shadow-sm" : "border-border bg-surface hover:border-muted"
                }`}
              >
                <span className={`text-[10px] font-semibold uppercase ${on ? "" : "text-muted"}`}>{d === today ? "oggi" : WEEKDAYS_SHORT[weekdayOf(d) - 1]}</span>
                <span className="text-lg font-bold leading-tight tabular-nums">{Number(d.slice(8))}</span>
                {sessionDays.has(d) && <span className={`absolute bottom-1 size-1 rounded-full ${on ? "bg-accent-text" : "bg-ok"}`} />}
              </button>
            );
          })}
          {task.dueDate > today && (
            <div className="flex shrink-0 flex-col items-center rounded-xl border border-dashed border-danger/50 px-2 py-1.5 text-danger" title="Giorno di consegna">
              <span className="text-[10px] font-semibold uppercase">consegna</span>
              <span className="text-lg font-bold leading-tight tabular-nums">{Number(task.dueDate.slice(8))}</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. how long */}
      <div>
        <StepTitle n={2}>Quanto</StepTitle>
        <div className="flex flex-wrap items-center gap-1.5">
          {durations.map((h) => (
            <button type="button" key={h} onClick={() => setHours(h)} className={`chip ${hours === h ? "chip-on" : ""}`}>
              {formatHours(h)}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-1">
            <button type="button" className="btn-secondary size-9 p-0" onClick={() => setHours(Math.max(0.25, hours - 0.25))} aria-label="Meno un quarto d'ora">
              <Minus className="size-4" />
            </button>
            <span className="min-w-14 text-center text-sm font-semibold tabular-nums">{formatHours(hours)}</span>
            <button type="button" className="btn-secondary size-9 p-0" onClick={() => setHours(Math.min(8, hours + 0.25))} aria-label="Più un quarto d'ora">
              <Plus className="size-4" />
            </button>
          </span>
        </div>
      </div>

      {/* 3. when */}
      <div>
        <StepTitle n={3}>Quando</StepTitle>
        {/* The afternoon: grey what is on, green the homework blocks, orange the session. Click to move it. */}
        <div
          role="presentation"
          onClick={pickOnStrip}
          className="relative h-12 cursor-pointer overflow-hidden rounded-xl border border-border bg-surface-2"
          title="Clicca per spostare la sessione"
        >
          {ticks.map((t) => (
            <span key={t} className="pointer-events-none absolute inset-y-0 border-l border-border" style={{ left: pct(t) }} />
          ))}
          {exit != null && exit > from && (
            <span className="pointer-events-none absolute inset-y-0 left-0 bg-school" style={{ width: pct(exit) }} title="Scuola" />
          )}
          {timed.filter((e) => toMinutes(e.end!) > from).map((e) => (
            <span
              key={e.id}
              title={`${e.title} · ${e.start}–${e.end}`}
              className={`pointer-events-none absolute inset-y-1.5 truncate rounded-md px-1 text-[10px] font-medium leading-9 ${
                e.block ? "border border-ok/60 bg-ok/15 text-ok" : "bg-muted/25 text-muted"
              }`}
              style={{ left: pct(toMinutes(e.start!)), width: `calc(${pct(toMinutes(e.end!))} - ${pct(toMinutes(e.start!))})` }}
            >
              {e.title}
            </span>
          ))}
          {(block || start != null) && (
            <span
              className="pointer-events-none absolute inset-y-1 flex items-center justify-center overflow-hidden rounded-md bg-accent px-1 text-[11px] font-semibold text-accent-text shadow-sm transition-all duration-300 ease-out"
              style={
                block
                  ? { left: pct(toMinutes(block.start!)), width: `calc(${pct(toMinutes(block.start!) + minutes)} - ${pct(toMinutes(block.start!))})` }
                  : { left: pct(start!), width: `calc(${pct(start! + minutes)} - ${pct(start!)})` }
              }
            >
              {/* A short session is too narrow for its time, which the button below says anyway. */}
              {minutes >= LABEL_MINUTES && (block ? block.start : fromMinutes(start!))}
            </span>
          )}
        </div>
        <div className="mt-1 flex justify-between px-0.5 text-[10px] tabular-nums text-muted">
          {ticks.filter((_, i) => i % 2 === 0).map((t) => (
            <span key={t}>{fromMinutes(t)}</span>
          ))}
        </div>

        {loading ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <Spinner /> Guardo cosa c&apos;è quel giorno…
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {blocks.length > 0 && (
              <div className="space-y-1.5">
                {blocks.map((b) => (
                  <button
                    type="button"
                    key={b.id}
                    onClick={() => setChoice({ kind: "block", id: b.id })}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${
                      block?.id === b.id ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-muted"
                    }`}
                  >
                    <CalendarCheck2 className="size-4 shrink-0 text-ok" />
                    <span className="min-w-0 flex-1 truncate">
                      Dentro <span className="font-semibold">{b.title}</span>
                    </span>
                    <span className="text-muted">
                      {b.start}–{b.end}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {starts.slice(0, 8).map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setChoice({ kind: "time", start: s })}
                  className={`chip tabular-nums ${!block && start === s ? "chip-on" : ""}`}
                >
                  {fromMinutes(s)}
                </button>
              ))}
              <label className="flex items-center gap-1.5 text-sm text-muted">
                {starts.length ? "o alle" : "Alle"}
                <input
                  type="time"
                  step={900}
                  className="input w-28 py-1"
                  value={start != null && !block ? fromMinutes(start) : ""}
                  onChange={(e) => e.target.value && setChoice({ kind: "time", start: toMinutes(e.target.value) })}
                />
              </label>
            </div>
            {starts.length === 0 && <p className="text-xs text-muted">Nessun orario libero per {formatHours(hours)} quel giorno: scegline uno tu.</p>}
          </div>
        )}
      </div>

      <ErrorNote error={error} reconnect={reconnect} />
      <button type="button" className="btn-primary w-full py-3" disabled={pending || (!block && start == null)} onClick={add}>
        {pending ? <Spinner /> : <Plus className="size-4" strokeWidth={2.5} />}
        {block
          ? `Aggiungi ${formatHours(hours)} dentro ${block.title}`
          : start != null
            ? `Aggiungi ${formatDateShort(date)}, ${fromMinutes(start)}–${fromMinutes(start + minutes)}`
            : "Scegli un orario"}
      </button>
    </div>
  );
}
