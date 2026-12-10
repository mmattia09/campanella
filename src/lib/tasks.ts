import "server-only";
import { randomBytes } from "node:crypto";
import { getColors } from "./config";
import { collectTasks, isHomeworkBlock, type TaskProgress } from "./event-model";
import { createEvent, deleteEvent, fetchEvent, listEvents, patchEvent, updateMeta } from "./events";
import { GoogleError } from "./google";
import type { Task } from "./meta";
import { addDays, fromMinutes, todayRome, toMinutes, type DateStr, type TimeStr } from "./time";

/** Window scanned to find tasks and their sessions. */
export const TASK_WINDOW = { back: 60, ahead: 180 };

export function newTaskId(): string {
  return "t_" + randomBytes(9).toString("base64url");
}

export async function loadTasks(): Promise<TaskProgress[]> {
  const today = todayRome();
  const events = await listEvents(addDays(today, -TASK_WINDOW.back), addDays(today, TASK_WINDOW.ahead));
  return collectTasks(events).sort((a, b) => Number(a.complete) - Number(b.complete) || a.dueDate.localeCompare(b.dueDate));
}

export async function loadTask(taskId: string): Promise<TaskProgress | null> {
  return (await loadTasks()).find((t) => t.id === taskId) ?? null;
}

export type TaskInput = { title: string; subject?: string; due?: DateStr; hours: number; notes?: string };

export function taskEventTitle(t: { title: string; subject?: string }) {
  return t.subject ? `Compito di ${t.subject}: ${t.title}` : `Compito: ${t.title}`;
}

/**
 * Create a task. With no anchor it gets its own all-day event on the due date;
 * anchored, it is stored on an existing event (e.g. the lesson it is due for).
 */
export async function createTask(input: TaskInput, anchorEventId?: string): Promise<{ eventId: string; task: Task }> {
  const task: Task = {
    id: newTaskId(),
    title: input.title,
    subject: input.subject || undefined,
    due: input.due || undefined,
    hours: input.hours,
    notes: input.notes || undefined,
  };
  if (anchorEventId) {
    const ev = await updateMeta(anchorEventId, (m, e) => ({
      ...m,
      tasks: [...(m.tasks ?? []), { ...task, due: task.due ?? e.date }],
    }));
    return { eventId: ev.id, task };
  }
  if (!task.due) throw new GoogleError("Serve una scadenza per creare il compito.");
  const ev = await createEvent({
    title: taskEventTitle(task),
    date: task.due,
    colorId: getColors().compito,
    meta: { v: 1, kind: "compito", tasks: [task] },
  });
  return { eventId: ev.id, task };
}

export async function updateTask(eventId: string, taskId: string, patch: Partial<Omit<Task, "id">>) {
  const ev = await updateMeta(eventId, (m) => {
    if (!m.tasks?.some((t) => t.id === taskId)) throw new GoogleError("Compito non trovato in questo evento.");
    return { ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)) };
  });
  // A task on its own all-day event: the event follows the task's due date and title.
  const own = ev.meta?.kind === "compito" && ev.allDay && ev.meta.tasks?.length === 1 ? ev.meta.tasks[0] : null;
  if (own && ("title" in patch || "subject" in patch || "due" in patch)) {
    const title = taskEventTitle(own);
    const date = own.due ?? ev.date;
    if (title !== ev.title || date !== ev.date) await patchEvent(eventId, { title, date });
  }
}

export async function deleteTask(task: TaskProgress) {
  // Sessions first: dedicated session events go, shared blocks just lose the allocation.
  for (const s of task.sessions) await removeSession(s.eventId, task.id);
  const ev = await fetchEvent(task.eventId);
  const others = (ev.meta?.tasks ?? []).filter((t) => t.id !== task.id);
  if (ev.meta?.kind === "compito" && others.length === 0) {
    await deleteEvent(task.eventId);
  } else {
    await updateMeta(task.eventId, (m) => ({ ...m, tasks: others }));
  }
}

export type SessionTarget =
  | { mode: "new"; date: DateStr; start: TimeStr; hours: number }
  | { mode: "block"; eventId: string; hours: number };

export async function addSession(task: Pick<Task, "id" | "title" | "subject">, target: SessionTarget) {
  if (!(target.hours > 0)) throw new GoogleError("Indica quante ore dedicare alla sessione.");
  const alloc = { taskId: task.id, hours: target.hours, title: task.title };
  if (target.mode === "block") {
    await updateMeta(target.eventId, (m, ev) => {
      // Only homework blocks and session events host sessions, not a lesson or a test.
      if (!isHomeworkBlock(ev)) throw new GoogleError("Questo evento non è un blocco per i compiti.");
      const existing = (m.allocations ?? []).find((a) => a.taskId === task.id);
      const allocations = existing
        ? (m.allocations ?? []).map((a) => (a.taskId === task.id ? { ...a, hours: a.hours + target.hours } : a))
        : [...(m.allocations ?? []), alloc];
      return { ...m, allocations };
    });
    return;
  }
  const end = toMinutes(target.start) + Math.round(target.hours * 60);
  if (end > 24 * 60) throw new GoogleError("La sessione finirebbe dopo mezzanotte.");
  await createEvent({
    title: task.subject ? `Compiti di ${task.subject}: ${task.title}` : `Compiti: ${task.title}`,
    date: target.date,
    start: target.start,
    end: fromMinutes(end),
    colorId: getColors().sessione,
    meta: { v: 1, kind: "sessione", allocations: [alloc] },
  });
}

export async function setSessionDone(eventId: string, taskId: string, done: boolean) {
  await updateMeta(eventId, (m) => {
    if (!m.allocations?.some((a) => a.taskId === taskId)) throw new GoogleError("Sessione non trovata.");
    return { ...m, allocations: m.allocations.map((a) => (a.taskId === taskId ? { ...a, done } : a)) };
  });
}

export async function removeSession(eventId: string, taskId: string) {
  const ev = await fetchEvent(eventId);
  if (!ev.meta?.allocations?.some((a) => a.taskId === taskId)) return;
  const rest = ev.meta.allocations.filter((a) => a.taskId !== taskId);
  if (ev.meta?.kind === "sessione" && rest.length === 0) {
    await deleteEvent(eventId);
    return;
  }
  await updateMeta(eventId, (m) => ({ ...m, allocations: rest }));
}
