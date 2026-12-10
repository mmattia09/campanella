/* Server component: rendered by the event page and by the drawer slot. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpenCheck, CalendarPlus, ExternalLink, ListPlus, MoveRight, UserRoundCog } from "lucide-react";
import { ChangeOutcomeButton, DeleteEventButton, SessionCheck } from "./event-actions";
import { GoogleProblem } from "./google-problem";
import { OutcomePrompt, ReplaceLessonsButton } from "./outcome-prompt";
import { eventColor } from "@/lib/colors";
import { Dot, ErrorNote } from "./ui";
import { getCalendar, getSchedule } from "@/lib/config";
import { describeCut, lessonCuts, needsOutcome, replacesLessons, type EventKind } from "@/lib/event-model";
import { eventsOnDay, getEvent, listEvents } from "@/lib/events";
import { load } from "@/lib/load";
import { dayOf, periodsCovered } from "@/lib/schedule";
import { addDays, formatDateLong, formatDateShort, formatHours, toRome, weekdayOf } from "@/lib/time";

const KIND_LABEL: Record<EventKind, string> = {
  lezione: "Lezione",
  pausa: "Ricreazione",
  verifica: "Verifica",
  evento: "Evento",
  supplenza: "Supplenza",
  sessione: "Sessione di compiti",
  compito: "Scadenza compiti",
  blocco: "Blocco compiti",
  altro: "Evento del calendario",
};

const OUTCOME_LABEL = { si: "È successo", no: "Non è successo", spostato: "Spostato", ignorato: "Ignorato" };

/**
 * An event with its outcome, tasks, sessions and actions. Shown as a page
 * (`/evento/[id]`) or, when opened from inside the app, in the side drawer.
 */
export async function EventDetail({ id }: { id: string }) {
  const result = await load(() => getEvent(id));
  if (!result.ok) {
    if (result.notFound) notFound();
    return <GoogleProblem failure={result} />;
  }
  const e = result.data;
  const schedule = getSchedule();
  const day = dayOf(schedule, weekdayOf(e.date));
  const periods = e.meta?.periods ?? (e.allDay || !day.enabled ? [] : periodsCovered(day, e.startMin, e.endMin));
  const color = eventColor(e, getCalendar()?.color ?? "#7986cb");
  // Lessons this event overlaps, with what would be left of each.
  const cuts = lessonCuts(e, eventsOnDay(await listEvents(e.date, addDays(e.date, 1)).catch(() => []), e.date));
  const replaces = cuts.map(describeCut);

  // "Aggiungi in quest'ora": the same day and periods (or time), and the
  // lesson's subject, already filled in.
  const subject = e.meta?.subject ?? (e.kind === "lezione" ? e.title : undefined);
  const addHref = (tipo: string) => {
    const q = new URLSearchParams({ tipo, data: e.date });
    if (periods.length) q.set("ore", periods.length > 1 ? `${periods[0]}-${periods.at(-1)}` : String(periods[0]));
    else if (e.start && e.end && e.date === e.endDate) {
      q.set("inizio", e.start);
      q.set("fine", e.end);
    }
    if (subject && tipo !== "evento") q.set("materia", subject);
    return `/aggiungi?${q}`;
  };
  const ADD = [
    ["verifica", "Verifica", BookOpenCheck],
    ["supplenza", "Supplenza", UserRoundCog],
    ["evento", "Evento", CalendarPlus],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="space-y-1 px-1">
        <p className="flex items-center gap-2 text-sm font-medium text-muted">
          <Dot color={color} /> {KIND_LABEL[e.kind]}
          {e.meta?.subject ? ` · ${e.meta.subject}` : ""}
        </p>
        <h1 className={`text-[26px] font-bold leading-tight tracking-tight ${e.meta?.outcome?.status === "no" ? "line-through opacity-60" : ""}`}>{e.title}</h1>
        <p className="text-muted first-letter:uppercase">
          {formatDateLong(e.date)}
          {e.start ? ` · ${e.start}–${e.end}` : " · tutto il giorno"}
        </p>
        {periods.length > 0 && (
          <p className="text-sm text-muted">{periods.length === 1 ? `${periods[0]}ª ora` : `Dalla ${periods[0]}ª alla ${periods.at(-1)}ª ora`}</p>
        )}
      </div>

      {e.broken && <ErrorNote error="Il blocco dati di Campanella in questo evento non è leggibile: correggilo o cancellalo dalla descrizione su Google Calendar." />}

      {needsOutcome(e) ? (
        <div className="card p-4">
          <OutcomePrompt
            eventId={e.id}
            title={e.title}
            schedule={schedule}
            replaces={replaces}
            removable={replacesLessons(e)}
            leaveTo={`/calendario?vista=giorno&data=${e.date}`}
          />
        </div>
      ) : (
        e.meta?.outcome && (
          <div className="card flex items-center justify-between p-4">
            <span className="font-medium">{OUTCOME_LABEL[e.meta.outcome.status]}</span>
            <ChangeOutcomeButton eventId={e.id} />
          </div>
        )
      )}

      {!needsOutcome(e) && cuts.some((c) => !c.locked) && (
        <div className="card p-4">
          <ReplaceLessonsButton eventId={e.id} lessons={replaces} />
        </div>
      )}

      {!!e.meta?.moves?.length && (
        <div className="card space-y-1 p-4 text-sm text-muted">
          {e.meta.moves.map((m, i) => (
            <p key={i} className="flex items-center gap-1.5">
              <MoveRight className="size-4" /> Spostato da {m.from.length > 10 ? `${formatDateShort(toRome(m.from).date)} ${toRome(m.from).time}` : formatDateShort(m.from)}
            </p>
          ))}
        </div>
      )}

      {e.text && (
        <div className="card whitespace-pre-wrap p-4 text-[15px]">{e.text}</div>
      )}

      {!!e.meta?.allocations?.length && (
        <section>
          <h2 className="section-title">Compiti in questa sessione</h2>
          <div className="card divide-y divide-border">
            {e.meta.allocations.map((a) => (
              <div key={a.taskId} className="flex items-center gap-3 px-4 py-3">
                <SessionCheck eventId={e.id} taskId={a.taskId} done={!!a.done} />
                <Link href={`/compiti/${encodeURIComponent(a.taskId)}`} className="min-w-0 flex-1 truncate font-medium">
                  {a.title ?? "Compito"}
                </Link>
                <span className="text-sm text-muted">{formatHours(a.hours)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!!e.meta?.tasks?.length && (
        <section>
          <h2 className="section-title">Compiti per questo giorno</h2>
          <div className="card divide-y divide-border">
            {e.meta.tasks.map((t) => (
              <Link key={t.id} href={`/compiti/${encodeURIComponent(t.id)}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className={`truncate font-medium ${t.done ? "text-muted line-through" : ""}`}>{t.title}</span>
                <span className="shrink-0 text-sm text-muted">{formatHours(t.hours)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!e.allDay && e.kind !== "verifica" && e.kind !== "supplenza" && (
        <section>
          <h2 className="section-title">Aggiungi in quest&apos;ora</h2>
          <div className="grid grid-cols-3 gap-2">
            {ADD.map(([tipo, label, Icon]) => (
              <Link key={tipo} href={addHref(tipo)} className="btn-secondary flex-col gap-1 px-2 text-sm sm:flex-row sm:gap-2">
                <Icon className="size-4" /> {label}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-2">
        <Link href={`/compiti/nuovo?evento=${encodeURIComponent(e.id)}`} className="btn-secondary">
          <ListPlus className="size-4" /> Aggiungi un compito per questo evento
        </Link>
        {e.htmlLink && (
          <a href={e.htmlLink} target="_blank" rel="noreferrer" className="btn-secondary">
            <ExternalLink className="size-4" /> Apri in Google Calendar
          </a>
        )}
        {e.meta?.kind && <DeleteEventButton eventId={e.id} date={e.date} />}
      </div>
    </div>
  );
}
