import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { TaskProgress } from "@/lib/event-model";
import type { Schedule } from "@/lib/schedule";
import { daysAway, diffDays, formatDateLong, formatHours, todayRome } from "@/lib/time";
import { SessionPlanner } from "./session-planner";
import { SessionList, TaskControls } from "./task-editor";
import { SubjectTag } from "./ui";

/**
 * Task page body, shared by /compiti/[id], its drawer and the organise link.
 * One column in the drawer; on a wide page (`wide`) the planner moves to the
 * right of the details. Decided by the room it has, not by the window.
 */
export function TaskDetail({
  task,
  schedule,
  subjects,
  token,
  wide = false,
}: {
  task: TaskProgress;
  schedule: Schedule;
  subjects: string[];
  token?: string;
  wide?: boolean;
}) {
  const today = todayRome();
  const left = diffDays(today, task.dueDate);
  const due = task.complete ? null : left < 0 ? "in ritardo" : left <= 1 ? `per ${daysAway(task.dueDate, today)}` : daysAway(task.dueDate, today);
  return (
    <div data-wide={wide || undefined} className="@container">
      <div className="space-y-5 @3xl:grid @3xl:grid-cols-2 @3xl:items-start @3xl:gap-8 @3xl:space-y-0">
        <div className="space-y-5">
          <header className="space-y-2 px-1">
            {task.subject && <SubjectTag subject={task.subject} />}
            <h1 className={`text-[26px] font-bold leading-tight tracking-tight ${task.complete ? "text-muted line-through" : ""}`}>{task.title}</h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-muted">
              <CalendarDays className="size-4" />
              <span className="first-letter:uppercase">{formatDateLong(task.dueDate)}</span>
              {due && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${left < 0 ? "bg-danger/15 text-danger" : left <= 1 ? "bg-accent-soft text-accent" : "bg-surface-2"}`}>
                  {due}
                </span>
              )}
            </p>
            <p className="text-sm text-muted">
              Segnato su{" "}
              {!token ? (
                <Link href={`/evento/${encodeURIComponent(task.eventId)}`} className="font-medium text-text underline decoration-border underline-offset-2 hover:decoration-text">
                  {task.eventTitle}
                </Link>
              ) : (
                <span className="font-medium text-text">{task.eventTitle}</span>
              )}
            </p>
          </header>

          <TaskControls task={task} subjects={subjects} token={token} />

          {task.notes && <div className="card whitespace-pre-wrap p-4 text-[15px]">{task.notes}</div>}

          <section>
            <h2 className="section-title">Sessioni</h2>
            <div className="card divide-y divide-border">
              <SessionList task={task} token={token} />
            </div>
          </section>
        </div>

        {!task.complete && (
          <section className="@3xl:sticky @3xl:top-8">
            <h2 className="section-title">{task.remaining > 0 ? `Pianifica ${formatHours(task.remaining)}` : "Pianifica un'altra sessione"}</h2>
            <div className="card p-4">
              <SessionPlanner key={task.sessions.length} task={task} schedule={schedule} token={token} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
