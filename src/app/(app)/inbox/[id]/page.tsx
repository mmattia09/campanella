import { notFound, redirect } from "next/navigation";
import { OrganizeForm } from "@/components/task-editor";
import { PageHeader } from "@/components/ui";
import { subjectsFrom } from "@/lib/event-model";
import { listEvents } from "@/lib/events";
import { inboxById } from "@/lib/inbox";
import { addDays, todayRome } from "@/lib/time";

export const metadata = { title: "Organizza" };

export default async function InboxItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = inboxById(id);
  if (!item) notFound();
  if (item.task_id) redirect(`/compiti/${encodeURIComponent(item.task_id)}`);
  const today = todayRome();
  const subjects = await listEvents(addDays(today, -21), addDays(today, 7)).then(subjectsFrom).catch(() => []);
  return (
    <>
      <PageHeader title="Organizza" subtitle="Controlla i dati e scegli dove segnarlo" />
      <OrganizeForm
        inboxId={item.id}
        subjects={subjects}
        initial={{ title: item.title, subject: item.subject ?? "", due: item.due ?? addDays(today, 1), hours: item.hours ?? 1, notes: item.notes ?? "" }}
      />
    </>
  );
}
