import Link from "next/link";
import type { TaskProgress } from "@/lib/event-model";
import type { Schedule } from "@/lib/schedule";
import { formatDateLong, formatHours } from "@/lib/time";
import { SessionList, SessionPlanner, TaskControls } from "./task-editor";
import { Progress } from "./task-row";

/** Task page body, shared by /compiti/[id] and the organise link. */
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
  /** Inside the app on desktop: details on the left, planning on the right. */
  wide?: boolean;
}) {
  return (
    <div data-wide={wide || undefined} className={`space-y-5 ${wide ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0" : ""}`}>
      <div className="space-y-5">
        <div className="space-y-1 px-1">
          {task.subject && <p className="text-sm font-medium text-muted">{task.subject}</p>}
          <h1 className={`text-[26px] font-bold leading-tight tracking-tight ${task.complete ? "text-muted line-through" : ""}`}>{task.title}</h1>
          <p className="text-muted">
            Per {formatDateLong(task.dueDate)}
          </p>
          {!token ? (
            <Link href={`/evento/${encodeURIComponent(task.eventId)}`} className="text-sm text-accent underline">
              Segnato su: {task.eventTitle}
            </Link>
          ) : (
            <p className="text-sm text-muted">Segnato su: {task.eventTitle}</p>
          )}
        </div>

        {task.notes && <div className="card whitespace-pre-wrap p-4 text-[15px]">{task.notes}</div>}

        <div className="card space-y-2 p-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">
              {formatHours(task.doneHours)} fatte su {formatHours(task.hours)}
            </span>
            <span className="text-muted">{task.remaining > 0 ? `${formatHours(task.remaining)} da assegnare` : "tutto assegnato"}</span>
          </div>
          <Progress value={task.doneHours} max={task.hours || 1} />
        </div>

        <TaskControls task={task} subjects={subjects} token={token} />

        <section>
          <h2 className="section-title">Sessioni</h2>
          <div className="card divide-y divide-border">
            <SessionList task={task} token={token} />
          </div>
        </section>
      </div>

      {!task.complete && (
        <section className={wide ? "lg:sticky lg:top-8" : ""}>
          <h2 className="section-title">{task.remaining > 0 ? `Assegna ${formatHours(task.remaining)}` : "Aggiungi una sessione"}</h2>
          <div className="card p-4">
            <SessionPlanner key={task.sessions.length} task={task} schedule={schedule} token={token} />
          </div>
        </section>
      )}
    </div>
  );
}
