import { notFound } from "next/navigation";
import { GoogleProblem } from "@/components/google-problem";
import { TaskDetail } from "@/components/task-detail";
import { getSchedule } from "@/lib/config";
import { subjectsFrom } from "@/lib/event-model";
import { listEvents } from "@/lib/events";
import { load } from "@/lib/load";
import { loadTask, TASK_WINDOW } from "@/lib/tasks";
import { addDays, todayRome } from "@/lib/time";

export const metadata = { title: "Compito" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const today = todayRome();
  const result = await load(async () => ({
    task: await loadTask(decodeURIComponent(id)),
    subjects: subjectsFrom(await listEvents(addDays(today, -TASK_WINDOW.back), addDays(today, TASK_WINDOW.ahead))),
  }));
  if (!result.ok) return <GoogleProblem failure={result} />;
  if (!result.data.task) notFound();
  return <TaskDetail task={result.data.task} schedule={getSchedule()} subjects={result.data.subjects} wide />;
}
