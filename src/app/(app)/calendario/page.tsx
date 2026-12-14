import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { TimeGrid } from "@/components/timeline";
import type { CalEvent, TaskProgress } from "@/lib/event-model";
import { getCalendar, getSchedule } from "@/lib/config";
import { eventsOnDay, listEvents } from "@/lib/events";
import { loadTasks } from "@/lib/tasks";
import { load } from "@/lib/load";
import { dayOf, type Schedule } from "@/lib/schedule";
import { addDays, formatDateLong, formatDateShort, isDateStr, startOfWeek, todayRome, weekdayOf, type DateStr } from "@/lib/time";

export const metadata = { title: "Calendario" };

type Search = { vista?: string; data?: string };
type View = "giorno" | "settimana";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const today = todayRome();
  const date = isDateStr(sp.data) ? sp.data : today;
  const schedule = getSchedule();
  const calColor = getCalendar()?.color ?? "#7986cb";
  // The whole week is loaded either way: it comes from the same snapshot.
  const weekStart = startOfWeek(date);
  const result = await load(() => listEvents(weekStart, addDays(weekStart, 7)));
  // Tasks due this week, wherever they were written down; from the same snapshot.
  const tasks = await loadTasks().catch(() => []);
  const props = { date, today, schedule, calColor, events: result.ok ? result.data : [], tasks };

  const body = (view: View) => (!result.ok ? <GoogleProblem failure={result} /> : <CalendarGrid view={view} {...props} />);

  // Without an explicit choice, phones open on the day and desktops on the week.
  if (sp.vista !== "giorno" && sp.vista !== "settimana") {
    return (
      <div data-full>
        <div className="lg:hidden">
          <CalendarHeader view="giorno" {...props} />
          {body("giorno")}
        </div>
        <div className="hidden lg:block">
          <CalendarHeader view="settimana" {...props} />
          {body("settimana")}
        </div>
      </div>
    );
  }
  return (
    <div data-full>
      <CalendarHeader view={sp.vista} {...props} />
      {body(sp.vista)}
    </div>
  );
}

type ViewProps = { view: View; date: DateStr; today: DateStr; schedule: Schedule; calColor: string; events: CalEvent[]; tasks: TaskProgress[] };

const href = (d: string, v: View) => `/calendario?vista=${v}&data=${d}`;

function CalendarHeader({ view, date, today }: ViewProps) {
  const from = view === "giorno" ? date : startOfWeek(date);
  const step = view === "giorno" ? 1 : 7;
  const title =
    view === "giorno"
      ? formatDateLong(date)
      : `${formatDateShort(from).replace(/^\S+ /, "")} – ${formatDateShort(addDays(from, 6)).replace(/^\S+ /, "")}`;
  return (
    <div className="mb-4 space-y-4 lg:flex lg:items-center lg:gap-4 lg:space-y-0">
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight first-letter:uppercase lg:text-[26px]">{title}</h1>
        <Link href={href(addDays(date, -step), view)} className="btn-secondary size-10 p-0" aria-label="Precedente">
          <ChevronLeft className="size-5" />
        </Link>
        <Link href={href(addDays(date, step), view)} className="btn-secondary size-10 p-0" aria-label="Successivo">
          <ChevronRight className="size-5" />
        </Link>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex flex-1 rounded-xl bg-surface-2 p-1 text-sm font-medium lg:w-64 lg:flex-none">
          {(["giorno", "settimana"] as const).map((v) => (
            <Link key={v} href={href(date, v)} className={`flex-1 rounded-lg py-1.5 text-center capitalize ${view === v ? "bg-surface shadow-sm" : "text-muted hover:text-text"}`}>
              {v}
            </Link>
          ))}
        </div>
        {date !== today && (
          <Link href={href(today, view)} className="btn-secondary py-2">
            Oggi
          </Link>
        )}
      </div>
    </div>
  );
}

function CalendarGrid({ view, date, schedule, calColor, events, tasks }: ViewProps) {
  let days: DateStr[] = [date];
  if (view === "settimana") {
    const from = startOfWeek(date);
    const all = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    // Weekend columns only when there is school or something on.
    days = all.filter((d, i) => i < 5 || dayOf(schedule, weekdayOf(d)).enabled || eventsOnDay(events, d).length > 0);
  }
  return (
    <>
      <div className="card p-2 lg:p-3">
        <TimeGrid
          compact={view === "settimana"}
          fill
          calendarColor={calColor}
          columns={days.map((d) => ({
            date: d,
            events: eventsOnDay(events, d),
            schedule: dayOf(schedule, weekdayOf(d)),
            tasks: tasks.filter((t) => t.dueDate === d),
          }))}
        />
      </div>
      <p className="mt-4 px-1 text-center text-xs text-muted">
        <span className="lg:hidden">Tocca</span>
        <span className="hidden lg:inline">Clicca</span> un&apos;ora libera per aggiungere lì una verifica, una supplenza o un evento.
      </p>
    </>
  );
}
