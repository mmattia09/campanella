import Link from "next/link";
import { Plus } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { TaskRow } from "@/components/task-row";
import { Empty, PageHeader } from "@/components/ui";
import { load } from "@/lib/load";
import { loadTasks } from "@/lib/tasks";
import { addDays, formatHours, todayRome } from "@/lib/time";

export const metadata = { title: "Compiti" };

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
        <PageHeader title="Compiti" subtitle={toPlan > 0 ? `${formatHours(toPlan)} ancora da assegnare` : open.length ? "Tutto pianificato" : undefined} action={action} />
      </div>
      <section>
        <h2 className="section-title">Da fare</h2>
        {open.length === 0 ? (
          <Empty>Nessun compito aperto. 🎉</Empty>
        ) : (
          <div className="card divide-y divide-border">
            {open.map((t) => (
              <TaskRow key={t.id} task={t} today={today} />
            ))}
          </div>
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
