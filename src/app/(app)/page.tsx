import Link from "next/link";
import { Check, ChevronRight, Inbox, NotebookPen } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { IgnoreAllButton, PendingOutcomes } from "@/components/outcome-prompt";
import { TaskRow } from "@/components/task-row";
import { TimeGrid } from "@/components/timeline";
import { eventColor } from "@/lib/colors";
import { Dot, Empty, PageHeader, SubjectTag } from "@/components/ui";
import { getCalendar, getSchedule } from "@/lib/config";
import { describeCut, lessonCuts, needsOutcome, replacesLessons } from "@/lib/event-model";
import { eventsOnDay, listEvents } from "@/lib/events";
import { countInbox } from "@/lib/inbox";
import { load } from "@/lib/load";
import { dayOf } from "@/lib/schedule";
import { loadTasks } from "@/lib/tasks";
import { addDays, daysAway, formatDateLong, formatDateShort, relativeDay, todayRome, WEEKDAYS, weekdayOf } from "@/lib/time";

export const metadata = { title: "Oggi" };

export default async function TodayPage() {
  const today = todayRome();
  const schedule = getSchedule();
  const calColor = getCalendar()?.color ?? "#7986cb";
  const result = await load(async () => {
    const [events, tasks] = await Promise.all([listEvents(addDays(today, -21), addDays(today, 15)), loadTasks()]);
    return { events, tasks };
  });
  const inbox = countInbox();

  if (!result.ok) {
    return (
      <>
        <PageHeader title="Oggi" subtitle={formatDateLong(today)} />
        <GoogleProblem failure={result} />
      </>
    );
  }

  const { events, tasks } = result.data;
  const pending = events.filter((e) => needsOutcome(e)).sort((a, b) => b.startISO.localeCompare(a.startISO));
  // Today and the next day with school or something on (tomorrow, or Monday
  // from a Friday), side by side.
  const busy = (d: string) => dayOf(schedule, weekdayOf(d)).enabled || eventsOnDay(events, d).some((e) => e.kind !== "pausa");
  const next = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, n)).find(busy) ?? addDays(today, 1);
  const days = [today, next].map((d) => ({
    date: d,
    label: d === today ? "Oggi" : d === addDays(today, 1) ? "Domani" : WEEKDAYS[weekdayOf(d) - 1],
    events: eventsOnDay(events, d),
    schedule: dayOf(schedule, weekdayOf(d)),
    tasks: tasks.filter((t) => t.dueDate === d),
  }));
  const upcomingTests = events.filter((e) => e.kind === "verifica" && e.date > today && e.date <= addDays(today, 14));
  const openTasks = tasks.filter((t) => !t.complete && t.dueDate <= addDays(today, 7));

  return (
    <div data-wide className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:gap-x-8 lg:gap-y-2">
      <div className="lg:col-span-2">
        <PageHeader title="Oggi" subtitle={formatDateLong(today)} />
      </div>

      <div className="contents lg:col-start-1 lg:row-start-2 lg:block">
        <section className="order-2">
          <h2 className="section-title">Oggi e {next === addDays(today, 1) ? "domani" : WEEKDAYS[weekdayOf(next) - 1]}</h2>
          {!busy(today) && !busy(next) ? (
            <Empty>Niente scuola e nessun impegno nei prossimi giorni.</Empty>
          ) : (
            <TimeGrid columns={days} calendarColor={calColor} />
          )}
        </section>
      </div>

      <div className="contents lg:col-start-2 lg:row-start-2 lg:block lg:space-y-6">
      {inbox > 0 && (
        <Link href="/inbox" className="card order-1 flex items-center gap-3 p-4 active:bg-surface-2 hover:bg-surface-2">
          <Inbox className="size-5 text-accent" />
          <span className="flex-1 font-medium">
            {inbox === 1 ? "1 compito da organizzare" : `${inbox} compiti da organizzare`}
          </span>
          <ChevronRight className="size-5 text-muted" />
        </Link>
      )}

      {pending.length > 0 && (
        <section className="order-1">
          <div className="flex items-baseline justify-between">
            <h2 className="section-title">Da confermare</h2>
            {pending.length > 1 && (
              <span className="mb-2 px-1">
                <IgnoreAllButton eventIds={pending.map((e) => e.id)} />
              </span>
            )}
          </div>
          <PendingOutcomes
            schedule={schedule}
            items={pending.map((e) => ({
              id: e.id,
              title: e.title,
              when: `${relativeDay(e.date, today)}${e.start ? ` · ${e.start}–${e.end}` : ""}`,
              color: eventColor(e, calColor),
              replaces: lessonCuts(e, eventsOnDay(events, e.date)).map(describeCut),
              removable: replacesLessons(e),
            }))}
          />
        </section>
      )}

      <section className="order-3">
        <h2 className="section-title">Compiti nei prossimi giorni</h2>
        {openTasks.length === 0 ? (
          <Empty>Nessun compito in scadenza questa settimana.</Empty>
        ) : (
          <div className="card divide-y divide-border">
            {openTasks.map((t) => (
              <TaskRow key={t.id} task={t} today={today} />
            ))}
          </div>
        )}
      </section>

      {upcomingTests.length > 0 && (
        <section className="order-3">
          <h2 className="section-title">Prossime verifiche</h2>
          <div className="card divide-y divide-border">
            {upcomingTests.map((e) => {
              // Studying is a task written on the test.
              const study = tasks.find((t) => t.eventId === e.id);
              return (
                <div key={e.id} className="flex items-center gap-2 pr-3">
                  <Link href={`/evento/${encodeURIComponent(e.id)}`} className="min-w-0 flex-1 space-y-1 py-3 pl-4 transition-colors active:bg-surface-2 hover:bg-surface-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Dot color={eventColor(e, calColor)} />
                      <span className="min-w-0 truncate font-medium">{e.title}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                      {e.meta?.subject && <SubjectTag subject={e.meta.subject} />}
                      <span>
                        <span className="font-medium text-text">{daysAway(e.date, today)}</span> · {formatDateShort(e.date)}
                        {e.start ? `, ${e.start}` : ""}
                      </span>
                    </span>
                  </Link>
                  <Link
                    href={study ? `/compiti/${encodeURIComponent(study.id)}` : `/compiti/nuovo?evento=${encodeURIComponent(e.id)}&studio=1`}
                    className="btn-secondary shrink-0 px-3 py-2 text-sm"
                    aria-label={study ? `Lo studio per ${e.title}` : `Pianifica lo studio per ${e.title}`}
                  >
                    {study?.complete ? <Check className="size-4 text-ok" /> : <NotebookPen className="size-4" />}
                    {study ? "Studio" : "Pianifica"}
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}
