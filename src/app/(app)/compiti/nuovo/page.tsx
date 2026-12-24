import { NewTaskForm } from "@/components/task-editor";
import { PageHeader } from "@/components/ui";
import { studyTitle, subjectsFrom } from "@/lib/event-model";
import { getEvent, listEvents } from "@/lib/events";
import { addDays, formatDateShort, todayRome } from "@/lib/time";

export const metadata = { title: "Nuovo compito" };

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ evento?: string; studio?: string }> }) {
  const { evento, studio } = await searchParams;
  const today = todayRome();
  const [subjects, anchor] = await Promise.all([
    listEvents(addDays(today, -21), addDays(today, 7)).then(subjectsFrom).catch(() => []),
    evento ? getEvent(evento).catch(() => null) : null,
  ]);
  // "Pianifica lo studio" on a test: the same form with its title filled in.
  const study = !!studio && anchor?.kind === "verifica";
  return (
    <>
      <PageHeader title={study ? "Pianifica lo studio" : "Nuovo compito"} subtitle={study ? "Stima le ore; poi scegli in quali giorni" : undefined} />
      <NewTaskForm
        subjects={subjects}
        anchorEvent={anchor ? { id: anchor.id, label: `${anchor.title} · ${formatDateShort(anchor.date)}` } : undefined}
        initialTitle={study && anchor ? studyTitle(anchor) : undefined}
        initialDue={anchor?.date}
        // A task added from a lesson is for that subject.
        initialSubject={anchor ? (anchor.meta?.subject ?? (anchor.kind === "lezione" ? anchor.title : undefined)) : undefined}
      />
    </>
  );
}
