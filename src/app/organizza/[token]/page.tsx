import { Bell } from "lucide-react";
import { GoogleProblem } from "@/components/google-problem";
import { TaskDetail } from "@/components/task-detail";
import { Toaster } from "@/components/toast";
import { OrganizeForm } from "@/components/task-editor";
import { getSchedule } from "@/lib/config";
import { subjectsFrom } from "@/lib/event-model";
import { listEvents } from "@/lib/events";
import { inboxByToken } from "@/lib/inbox";
import { load } from "@/lib/load";
import { loadTask } from "@/lib/tasks";
import { addDays, todayRome } from "@/lib/time";

export const metadata = { title: "Organizza", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Opened from an iOS Shortcut, usually in Safari, where the PWA's session
 * cookie doesn't exist: the unguessable token in the URL is the credential,
 * and it only reaches this one inbox item and the task made from it.
 */
export default async function OrganizePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const item = inboxByToken(token);
  const today = todayRome();

  let body: React.ReactNode;
  if (!item) {
    body = <p className="card p-6 text-center text-muted">Link non valido o scaduto.</p>;
  } else if (item.task_id) {
    const result = await load(async () => ({
      task: await loadTask(item.task_id!),
      subjects: subjectsFrom(await listEvents(addDays(today, -21), addDays(today, 7))),
    }));
    body = !result.ok ? (
      <GoogleProblem failure={result} />
    ) : result.data.task ? (
      <>
        <p className="mb-4 rounded-xl bg-ok/10 px-4 py-3 text-sm font-medium text-ok">Salvato nel calendario. Ora puoi dividerlo in sessioni.</p>
        <TaskDetail task={result.data.task} schedule={getSchedule()} subjects={result.data.subjects} token={token} />
      </>
    ) : (
      <p className="card p-6 text-center text-muted">Il compito non è più nel calendario.</p>
    );
  } else {
    const subjects = await listEvents(addDays(today, -21), addDays(today, 7)).then(subjectsFrom).catch(() => []);
    body = (
      <>
        <h1 className="mb-1 px-1 text-[26px] font-bold tracking-tight">Organizza</h1>
        <p className="mb-4 px-1 text-sm text-muted">Controlla i dati e scegli dove segnarlo.</p>
        <OrganizeForm
          token={token}
          subjects={subjects}
          initial={{ title: item.title, subject: item.subject ?? "", due: item.due ?? addDays(today, 1), hours: item.hours ?? 1, notes: item.notes ?? "" }}
        />
      </>
    );
  }

  return (
    <div className="pt-safe mx-auto min-h-dvh max-w-xl px-4 pb-16">
      <p className="flex items-center gap-2 py-3 text-sm font-semibold text-muted">
        <span className="flex size-6 items-center justify-center rounded-md bg-accent text-accent-text">
          <Bell className="size-3.5" strokeWidth={2.5} />
        </span>
        Campanella
      </p>
      {body}
      <Toaster />
    </div>
  );
}
