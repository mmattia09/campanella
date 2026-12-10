import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { TimeGrid } from "@/components/timeline";
import { getCalendar, getSchedule } from "@/lib/config";
import { eventsOnDay, listEvents } from "@/lib/events";
import { load } from "@/lib/load";
import { dayOf } from "@/lib/schedule";
import { addDays, formatDateLong, formatDateShort, isDateStr, startOfWeek, todayRome, weekdayOf } from "@/lib/time";

export const metadata = { title: "Calendario" };

type Search = { vista?: string; data?: string };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const view = sp.vista === "settimana" ? "settimana" : "giorno";
  const today = todayRome();
  const date = isDateStr(sp.data) ? sp.data : today;
  const schedule = getSchedule();
  const calColor = getCalendar()?.color ?? "#7986cb";

  const from = view === "giorno" ? date : startOfWeek(date);
  const to = view === "giorno" ? addDays(date, 1) : addDays(from, 7);
  const step = view === "giorno" ? 1 : 7;
  const result = await load(() => listEvents(from, to));

  const href = (d: string, v = view) => `/calendario?vista=${v}&data=${d}`;
  const title =
    view === "giorno"
      ? formatDateLong(date)
      : `${formatDateShort(from).replace(/^\S+ /, "")} – ${formatDateShort(addDays(from, 6)).replace(/^\S+ /, "")}`;

  let days: string[] = [date];
  if (view === "settimana") {
    const all = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    const events = result.ok ? result.data : [];
    // Weekend columns only when there is school or something on.
    days = all.filter((d, i) => i < 5 || dayOf(schedule, weekdayOf(d)).enabled || eventsOnDay(events, d).length > 0);
  }

  return (
    <div data-wide className="space-y-4">
      <div className="flex items-center gap-2 px-1">
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight first-letter:uppercase">{title}</h1>
        <Link href={href(addDays(date, -step))} className="btn-secondary size-10 p-0" aria-label="Precedente">
          <ChevronLeft className="size-5" />
        </Link>
        <Link href={href(addDays(date, step))} className="btn-secondary size-10 p-0" aria-label="Successivo">
          <ChevronRight className="size-5" />
        </Link>
      </div>

      <div className="flex items-center gap-2 lg:justify-end">
        <div className="flex flex-1 rounded-xl lg:max-w-xs lg:flex-none lg:basis-72 bg-surface-2 p-1 text-sm font-medium">
          {(["giorno", "settimana"] as const).map((v) => (
            <Link key={v} href={href(date, v)} className={`flex-1 rounded-lg py-1.5 text-center capitalize ${view === v ? "bg-surface shadow-sm" : "text-muted"}`}>
              {v}
            </Link>
          ))}
        </div>
        {date !== today && (
          <Link href={href(today)} className="btn-secondary py-2">
            Oggi
          </Link>
        )}
      </div>

      {!result.ok ? (
        <GoogleProblem failure={result} />
      ) : (
        <div className="card p-2">
          <TimeGrid
            compact={view === "settimana"}
            calendarColor={calColor}
            columns={days.map((d) => ({ date: d, events: eventsOnDay(result.data, d), schedule: dayOf(schedule, weekdayOf(d)) }))}
          />
        </div>
      )}
      <p className="px-1 text-center text-xs text-muted">Tocca un&apos;ora libera per aggiungere lì una verifica, una supplenza o un evento.</p>
    </div>
  );
}
