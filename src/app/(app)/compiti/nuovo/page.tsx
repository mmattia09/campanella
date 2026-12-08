import { NewTaskForm } from "@/components/task-editor";
import { PageHeader } from "@/components/ui";
import { subjectsFrom } from "@/lib/event-model";
import { getEvent, listEvents } from "@/lib/events";
import { addDays, formatDateShort, todayRome } from "@/lib/time";

export const metadata = { title: "Nuovo compito" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const { evento } = await searchParams;
  const today = todayRome();
  const [subjects, anchor] = await Promise.all([
    listEvents(addDays(today, -21), addDays(today, 7)).then(subjectsFrom).catch(() => []),
    evento ? getEvent(evento).catch(() => null) : null,
  ]);
  return (
    <>
      <PageHeader title="Nuovo compito" />
      <NewTaskForm
        subjects={subjects}
        anchorEvent={anchor ? { id: anchor.id, label: `${anchor.title} · ${formatDateShort(anchor.date)}` } : undefined}
        initialDue={anchor?.date}
        // A task added from a lesson is for that subject.
        initialSubject={anchor ? (anchor.meta?.subject ?? (anchor.kind === "lezione" ? anchor.title : undefined)) : undefined}
      />
    </>
  );
}
