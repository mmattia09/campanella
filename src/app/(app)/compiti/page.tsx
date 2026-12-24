import Link from "next/link";
import { Plus } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { TaskRow } from "@/components/task-row";
import { Empty, PageHeader } from "@/components/ui";
import { load } from "@/lib/load";
import { loadTasks } from "@/lib/tasks";
import { tasksByDay } from "@/lib/event-model";
import { addDays, diffDays, formatDateLong, formatHours, todayRome, type DateStr } from "@/lib/time";

export const metadata = { title: "Compiti" };

function dayLabel(day: DateStr | "late", today: DateStr): string {
  if (day === "late") return "In ritardo";
  const d = diffDays(today, day);
  if (d === 0) return "Oggi";
  if (d === 1) return "Domani";
  const long = formatDateLong(day);
  return long.charAt(0).toUpperCase() + long.slice(1);
}

export default async function TasksPage() {
  const today = todayRome();
  const result = await load(loadTasks);
  const action = (
    <Link href="/compiti/nuovo" className="btn-primary px-3 py-2">
      <Plus className="size-4" /> Nuovo
    </Link>
  );
  if (!result.ok)
    return (
      <>
          <PageHeader title="Compiti" action={action} />
        <GoogleProblem failure={result} />
      </>
    );

  const open = result.data.filter((t) => !t.complete);
  const done = result.data.filter((t) => t.complete && t.dueDate >= addDays(today, -14)).reverse();
  const toPlan = open.reduce((n, t) => n + t.remaining, 0);

  return (
    <div data-wide className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8 lg:gap-y-2 lg:space-y-0">
      <div className="lg:col-span-2">
        <PageHeader title="Compiti" subtitle={toPlan > 0 ? `${formatHours(toPlan)} ancora da pianificare` : open.length ? "Tutto pianificato" : undefined} action={action} />
      </div>
      <section className="space-y-4">
        {open.length === 0 ? (
          <>
            <h2 className="section-title">Da fare</h2>
            <Empty>Nessun compito aperto. 🎉</Empty>
          </>
        ) : (
          tasksByDay(open, today).map((g) => (
            <div key={g.day}>
              <h2 className={`section-title ${g.day === "late" ? "text-danger" : ""}`}>{dayLabel(g.day, today)}</h2>
              <div className="card divide-y divide-border">
                {g.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} showDue={false} />
                ))}
              </div>
            </div>
          ))
        )}
      </section>
      {done.length > 0 && (
        <section>
          <h2 className="section-title">Completati di recente</h2>
          <div className="card divide-y divide-border">
            {done.map((t) => (
              <TaskRow key={t.id} task={t} today={today} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
