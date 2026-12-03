"use client";

import { dayOf, type Schedule } from "@/lib/schedule";
import { addDays, formatDateShort, todayRome, weekdayOf, type DateStr } from "@/lib/time";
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

/** Pick a day, then school periods ("3ª ora", or 2ª–3ª), a free time or the whole day. */
export function SlotPicker({ schedule, value, onChange, allowAllDay = true }: { schedule: Schedule; value: SlotState; onChange: (s: SlotState) => void; allowAllDay?: boolean }) {
  const today = todayRome();
  const day = dayOf(schedule, weekdayOf(value.date));
  const school = day.enabled && day.periods.length > 0;
  const quick = Array.from({ length: 7 }, (_, i) => addDays(today, i));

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
      <div>
        <span className="label">Giorno</span>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {quick.map((d) => (
            <button
              type="button"
              key={d}
              onClick={() => setDate(d)}
              className={`chip shrink-0 ${value.date === d ? "chip-on" : ""}`}
            >
              {d === today ? "Oggi" : d === addDays(today, 1) ? "Domani" : formatDateShort(d)}
            </button>
          ))}
        </div>
        <input type="date" className="input mt-2" value={value.date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>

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
            className={`flex-1 rounded-lg py-1.5 disabled:opacity-40 ${value.mode === m ? "bg-surface shadow-sm" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {value.mode === "ore" && school && (
        <div>
          <span className="label">Tocca un&apos;ora, poi un&apos;altra per coprirne più di una</span>
          <div className="grid grid-cols-3 gap-1.5">
            {day.periods.map((p, i) => {
              const n = i + 1;
              const on = lo != null && hi != null && n >= lo && n <= hi;
              return (
                <button type="button" key={n} onClick={() => tapPeriod(n)} className={`chip flex-col py-2 ${on ? "chip-on" : ""}`}>
                  <span className="text-[15px] font-bold">{n}ª</span>
                  <span className="text-[11px] opacity-80">
                    {p.start}–{p.end}
                  </span>
                </button>
              );
            })}
          </div>
          {lo != null && hi != null && (
            <p className="mt-2 text-sm text-muted">
              {lo === hi ? `${lo}ª ora` : `Dalla ${lo}ª alla ${hi}ª ora`} · {day.periods[lo - 1].start}–{day.periods[hi - 1].end}
            </p>
          )}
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
