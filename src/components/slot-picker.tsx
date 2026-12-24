"use client";

import { dayOf, periodsRange, type Schedule } from "@/lib/schedule";
import { addDays, formatDateLong, formatDateShort, todayRome, WEEKDAYS_SHORT, weekdayOf, type DateStr } from "@/lib/time";
import type { SlotInput } from "@/app/actions";

export type SlotState = {
  date: DateStr;
  mode: "ore" | "orario" | "giornata";
  from: number | null;
  to: number | null;
  start: string;
  end: string;
};

export function initialSlot(schedule: Schedule, date: DateStr, period?: number): SlotState {
  const day = dayOf(schedule, weekdayOf(date));
  const school = day.enabled && day.periods.length > 0;
  const p = period && school && period <= day.periods.length ? period : null;
  return { date, mode: school ? "ore" : "orario", from: p, to: p, start: "15:00", end: "16:00" };
}

export function slotToInput(s: SlotState): SlotInput | null {
  if (s.mode === "giornata") return { mode: "giornata", date: s.date };
  if (s.mode === "orario") return { mode: "orario", date: s.date, start: s.start, end: s.end };
  if (s.from == null) return null;
  return { mode: "ore", date: s.date, from: s.from, to: s.to ?? s.from };
}

/** An event's current place, as the picker shows it: its periods when it sits exactly on them. */
export function eventSlot(schedule: Schedule, e: { date: DateStr; start: string | null; end: string | null; periods: number[] }): SlotState {
  const base = { date: e.date, from: null, to: null, start: e.start ?? "15:00", end: e.end ?? "16:00" };
  if (!e.start || !e.end) return { ...base, mode: "giornata" };
  const [from, to] = [e.periods[0], e.periods.at(-1)];
  const range = from && to ? periodsRange(dayOf(schedule, weekdayOf(e.date)), from, to) : null;
  if (from && to && range?.start === e.start && range.end === e.end) return { ...base, mode: "ore", from, to };
  return { ...base, mode: "orario" };
}

/** A week of days from `first`, one tap each, and a date field for any other. */
export function DayPicker({ value, onChange, first }: { value?: DateStr; onChange: (d: DateStr) => void; first: DateStr }) {
  const today = todayRome();
  const quick = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const other = !!value && !quick.includes(value);
  return (
    <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
      {quick.map((d) => (
        <button
          type="button"
          key={d}
          onClick={() => onChange(d)}
          aria-pressed={value === d}
          aria-label={formatDateLong(d)}
          className={`flex min-w-0 flex-col items-center rounded-xl border py-1.5 transition active:scale-95 ${
            value === d ? "border-accent bg-accent text-accent-text shadow-sm" : "border-border bg-surface hover:border-muted"
          }`}
        >
          <span className={`text-[10px] font-semibold uppercase ${value === d ? "" : "text-muted"}`}>{d === today ? "oggi" : WEEKDAYS_SHORT[weekdayOf(d) - 1]}</span>
          <span className="text-lg font-bold leading-tight tabular-nums">{Number(d.slice(8))}</span>
        </button>
      ))}
      <label className={`col-span-7 mt-1 flex items-center justify-between gap-3 rounded-xl border px-3 ${other ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}>
        <span className="shrink-0 text-sm text-muted">Altro giorno</span>
        <input
          type="date"
          className="min-w-0 bg-transparent text-right text-[16px] font-medium outline-none"
          value={value ?? ""}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

/** Pick a day, then school periods ("3ª ora", or 2ª–3ª), a free time or the whole day. */
export function SlotPicker({ schedule, value, onChange, allowAllDay = true }: { schedule: Schedule; value: SlotState; onChange: (s: SlotState) => void; allowAllDay?: boolean }) {
  const today = todayRome();
  const day = dayOf(schedule, weekdayOf(value.date));
  const school = day.enabled && day.periods.length > 0;

  function setDate(date: DateStr) {
    const d = dayOf(schedule, weekdayOf(date));
    const hasSchool = d.enabled && d.periods.length > 0;
    const keep = value.from != null && value.from <= d.periods.length && (value.to ?? value.from) <= d.periods.length;
    onChange({
      ...value,
      date,
      mode: value.mode === "ore" && !hasSchool ? "orario" : value.mode,
      from: keep ? value.from : null,
      to: keep ? value.to : null,
    });
  }

  function tapPeriod(n: number) {
    const { from, to } = value;
    if (from == null || (from !== to && to != null)) return onChange({ ...value, from: n, to: n });
    if (n === from) return onChange({ ...value, from: n, to: n });
    // Second tap extends to a range of consecutive periods.
    onChange({ ...value, from: Math.min(from, n), to: Math.max(from, n) });
  }

  const lo = value.from != null ? Math.min(value.from, value.to ?? value.from) : null;
  const hi = value.from != null ? Math.max(value.from, value.to ?? value.from) : null;

  return (
    <div className="space-y-3">
      <DayPicker value={value.date} onChange={setDate} first={today} />

      <div className="flex rounded-xl bg-surface-2 p-1 text-sm font-medium">
        {(
          [
            ["ore", "Ore di scuola"],
            ["orario", "Orario libero"],
            ...(allowAllDay ? [["giornata", "Tutto il giorno"]] : []),
          ] as [SlotState["mode"], string][]
        ).map(([m, label]) => (
          <button
            type="button"
            key={m}
            disabled={m === "ore" && !school}
            onClick={() => onChange({ ...value, mode: m })}
            aria-pressed={value.mode === m}
            className={`flex-1 rounded-lg py-1.5 disabled:opacity-40 ${value.mode === m ? "bg-surface shadow-sm" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {value.mode === "ore" && school && (
        <div>
          <p className="mb-2 text-xs text-muted">Scegli un&apos;ora; poi un&apos;altra per coprirne più di una.</p>
          <div className="grid grid-cols-3 gap-1.5">
            {day.periods.map((p, i) => {
              const n = i + 1;
              const on = lo != null && hi != null && n >= lo && n <= hi;
              return (
                <button type="button" key={n} onClick={() => tapPeriod(n)} className={`chip flex-col rounded-xl py-2 ${on ? "chip-on" : ""}`}>
                  <span className="text-[15px] font-bold">{n}ª</span>
                  <span className="text-[11px] opacity-80">
                    {p.start}–{p.end}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {value.mode === "ore" && !school && <p className="text-sm text-muted">Niente scuola in questo giorno: usa l&apos;orario libero.</p>}

      {value.mode === "orario" && (
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="label">Inizio</span>
            <input type="time" className="input" value={value.start} onChange={(e) => onChange({ ...value, start: e.target.value })} />
          </label>
          <label>
            <span className="label">Fine</span>
            <input type="time" className="input" value={value.end} onChange={(e) => onChange({ ...value, end: e.target.value })} />
          </label>
        </div>
      )}
    </div>
  );
}

/** "mer 16 dic · 2ª–3ª ora, 09:00–11:00" */
export function describeSlot(schedule: Schedule, s: SlotState): string {
  const day = formatDateShort(s.date);
  if (s.mode === "giornata") return `${day} · tutto il giorno`;
  if (s.mode === "orario") return `${day} · ${s.start}–${s.end}`;
  if (s.from == null) return day;
  const periods = dayOf(schedule, weekdayOf(s.date)).periods;
  const lo = Math.min(s.from, s.to ?? s.from);
  const hi = Math.max(s.from, s.to ?? s.from);
  const when = periods[lo - 1] && periods[hi - 1] ? `, ${periods[lo - 1].start}–${periods[hi - 1].end}` : "";
  return `${day} · ${lo === hi ? `${lo}ª ora` : `${lo}ª–${hi}ª ora`}${when}`;
}
