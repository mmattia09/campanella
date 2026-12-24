"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { getColors, getSchedule, setCalendar, setColors, setSchedule } from "@/lib/config";
import { GOOGLE_COLORS } from "@/lib/colors";
import { eventsOnDay, eventsVersion, forgetEvents, listCalendars, listEvents, createEvent, deleteEvent, patchEvent, syncEvents, updateMeta, readEvent } from "@/lib/events";
import { canEditEvent, describeCut, isHomeworkBlock, lessonCuts, lowerFirst, replacesLessons, type CalEvent } from "@/lib/event-model";
import { deleteTokens } from "@/lib/google";
import { deleteInboxItem as dbDeleteInbox, inboxById, inboxByToken, markOrganized, unmarkOrganized, updateInboxFields } from "@/lib/inbox";
import { toFailure, type Failure } from "@/lib/load";
import { dayOf, inferSchedule, periodsRange, validateDay, type Schedule } from "@/lib/schedule";
import { ScheduleSchema } from "@/lib/schedule-schema";
import { getUser } from "@/lib/session";
import { addSession, createTask, deleteTask, loadTask, removeSession, setSessionDone, updateTask } from "@/lib/tasks";
import { addDays, isDateStr, isTimeStr, todayRome, toMinutes, weekdayOf } from "@/lib/time";
import { ifSaveFails, withWrites, writeInline } from "@/lib/writes";

/**
 * `batch`: the Google writes the action queued (see writes.ts). They reach
 * Google after the answer; the browser follows them through /api/sync.
 * `version`: the events' version the refreshed page shows, so the browser
 * doesn't reload it again for the action's own changes.
 */
export type ActionResult<T = null> = { ok: true; data: T; batch?: string; version?: number } | Failure;

/**
 * Every action is authorised either by the signed-in session or, for the
 * organise page opened from a Shortcut, by that inbox item's secret token —
 * which only grants access to that one item and its task.
 */
async function authorize(token?: string | null): Promise<{ inboxId?: string; taskId?: string | null }> {
  if (token) {
    const item = inboxByToken(token);
    if (!item) throw new Error("Link di organizzazione non valido o già usato.");
    // The organise page has no way to hear of a failure later: wait for Google.
    writeInline();
    return { inboxId: item.id, taskId: item.task_id };
  }
  if (!(await getUser())) throw new Error("Sessione scaduta: accedi di nuovo.");
  return {};
}

/**
 * After an action, "page" re-renders the page it was called from and drops
 * the pages the browser kept from earlier visits, so none shows data from
 * before the change; prefetched routes (loading states, nav links) stay.
 * "all" drops those too.
 */
async function run<T>(fn: () => Promise<T>, opts: { after?: "page" | "all" | "none" } = {}): Promise<ActionResult<T>> {
  try {
    const { value: data, batch } = await withWrites(fn);
    const after = opts.after ?? "page";
    if (after === "page") refresh();
    else if (after === "all") revalidatePath("/", "layout");
    const version = after === "none" ? undefined : eventsVersion();
    return { ok: true, data, ...(batch && { batch }), ...(version !== undefined && { version }) };
  } catch (e) {
    return toFailure(e);
  }
}

/**
 * An organise link reaches only its own task: the event holding it and the
 * events of its sessions. Without the event check, a link could be used to
 * write into any event of the calendar.
 */
async function requireTaskAccess(auth: { inboxId?: string; taskId?: string | null }, taskId: string, eventId?: string) {
  if (!auth.inboxId) return;
  if (auth.taskId !== taskId) throw new Error("Questo link non dà accesso a questo compito.");
  if (eventId === undefined) return;
  const task = await loadTask(taskId);
  if (!task || (task.eventId !== eventId && !task.sessions.some((s) => s.eventId === eventId))) {
    throw new Error("Questo link non dà accesso a questo evento.");
  }
}

/* ------------------------------------------------------------------ sync */

/**
 * The calendar changed outside the app (`/api/sync` said so): re-render the
 * page and drop every page the browser kept, prefetched ones included.
 */
export async function showLatest(): Promise<ActionResult<{ version: number }>> {
  return run(
    async () => {
      await authorize();
      return { version: eventsVersion() };
    },
    { after: "all" },
  );
}

/** "Aggiorna": always ask Google, then re-render. */
export async function forceSync(): Promise<ActionResult<{ version: number }>> {
  return run(async () => {
    await authorize();
    await syncEvents(true);
    return { version: eventsVersion() };
  }, { after: "all" });
}

/** "Ignora tutte": stop asking about these events, deleting nothing. */
export async function ignoreOutcomes(eventIds: string[]): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const ids = z.array(z.string().min(1)).max(50).parse(eventIds);
    const at = new Date().toISOString();
    for (const id of ids) {
      await updateMeta(id, (m, ev) => (m.outcome ? m : { ...m, kind: m.kind ?? kindOf(ev), outcome: { status: "ignorato", at } }));
    }
    return null;
  });
}

/* ------------------------------------------------------------------ slots */

const SlotSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ore"), date: z.string(), from: z.number().int().min(1), to: z.number().int().min(1) }),
  z.object({ mode: z.literal("orario"), date: z.string(), start: z.string(), end: z.string() }),
  z.object({ mode: z.literal("giornata"), date: z.string() }),
]);
export type SlotInput = z.infer<typeof SlotSchema>;

function resolveSlot(slot: SlotInput): { date: string; start?: string; end?: string; periods?: number[] } {
  if (!isDateStr(slot.date)) throw new Error("Data non valida.");
  if (slot.mode === "giornata") return { date: slot.date };
  if (slot.mode === "orario") {
    if (!isTimeStr(slot.start) || !isTimeStr(slot.end) || toMinutes(slot.end) <= toMinutes(slot.start)) {
      throw new Error("Orario non valido: la fine deve venire dopo l'inizio.");
    }
    return { date: slot.date, start: slot.start, end: slot.end };
  }
  const day = dayOf(getSchedule(), weekdayOf(slot.date));
  const range = periodsRange(day, Math.min(slot.from, slot.to), Math.max(slot.from, slot.to));
  if (!range) throw new Error("Quelle ore non esistono nell'orario di quel giorno.");
  const periods = [];
  for (let p = Math.min(slot.from, slot.to); p <= Math.max(slot.from, slot.to); p++) periods.push(p);
  return { date: slot.date, ...range, periods };
}

/* ------------------------------------------------------------- quick add */

const QuickAddSchema = z.object({
  // "interrogazione" is stored as a "verifica" with `oral`: same colour, same rules.
  kind: z.enum(["verifica", "interrogazione", "evento", "supplenza"]),
  title: z.string().trim().min(1, "Scrivi un titolo.").max(200, "Il titolo è troppo lungo (al massimo 200 caratteri)."),
  subject: z.string().trim().max(80, "La materia è troppo lunga (al massimo 80 caratteri).").optional(),
  notes: z.string().max(4000, "Le note sono troppo lunghe (al massimo 4000 caratteri).").optional(),
  slot: SlotSchema,
});

export async function quickAdd(
  input: z.infer<typeof QuickAddSchema>,
): Promise<ActionResult<{ id: string; past: boolean; replaces: string[]; removable: boolean }>> {
  return run(async () => {
    await authorize();
    const data = QuickAddSchema.parse(input);
    const slot = resolveSlot(data.slot);
    const colors = getColors();
    const oral = data.kind === "interrogazione";
    const kind = data.kind === "interrogazione" ? "verifica" : data.kind;
    const title = lowerFirst(
      data.kind !== "evento" && data.subject && !data.title.toLowerCase().includes(data.subject.toLowerCase())
        ? `${data.title} – ${data.subject}`
        : data.title,
    );
    const ev = await createEvent({
      title,
      date: slot.date,
      start: slot.start,
      end: slot.end,
      colorId: colors[kind],
      text: data.notes?.trim() ?? "",
      meta: { v: 1, kind, oral: kind === "verifica" ? oral : undefined, subject: data.subject || undefined, periods: slot.periods },
    });
    const past = new Date(ev.endISO).getTime() <= Date.now();
    // For an event added after the fact, the "è successo?" that follows names the lessons it overlaps.
    const replaces = past ? lessonCuts(ev, eventsOnDay(await listEvents(ev.date, addDays(ev.date, 1)), ev.date)).map(describeCut) : [];
    return { id: ev.id, past, replaces, removable: replacesLessons(ev) };
  });
}

const EditEventSchema = QuickAddSchema.pick({ title: true, subject: true, notes: true }).extend({ slot: SlotSchema.optional() });

/**
 * Change a test, substitution or event. `notes` and `slot` only when they
 * changed: rewriting them would drop a description's formatting or the end of
 * an event of several days. Moved to another time, the event keeps where it
 * was and is asked about again ("è successo?") once the new one passes.
 */
export async function editEvent(eventId: string, input: z.infer<typeof EditEventSchema>): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const data = EditEventSchema.parse(input);
    const ev = await readEvent(eventId);
    if (!canEditEvent(ev)) throw new Error("Questo evento si può modificare solo da Google Calendar.");
    const slot = data.slot && resolveSlot(data.slot);
    const at = new Date().toISOString();
    await patchEvent(
      eventId,
      {
        title: data.title === ev.title ? undefined : lowerFirst(data.title),
        text: data.notes?.trim(),
        ...(slot && { date: slot.date, start: slot.start, end: slot.end }),
      },
      (m) => ({
        ...m,
        kind: m.kind ?? kindOf(ev),
        subject: data.subject || undefined,
        ...(slot && { periods: slot.periods, outcome: undefined, moves: [...(m.moves ?? []), moveOf(ev, slot, at)] }),
      }),
    );
    return null;
  });
}

/* --------------------------------------------------------------- outcome */

/** What is remembered of an event's previous time. */
const moveOf = (ev: CalEvent, slot: { date: string; start?: string }, at: string) => ({
  from: ev.allDay ? ev.date : ev.startISO,
  to: slot.start ? `${slot.date}T${slot.start}` : slot.date,
  at,
});

const kindOf = (ev: CalEvent) => (ev.kind === "verifica" || ev.kind === "supplenza" ? ev.kind : "evento");

/**
 * Give an event's time back from the lessons it overlaps, on this one day (the
 * series stays): a lesson covered whole is deleted, one covered at the start or
 * end is shortened, one covered in the middle is split in two. Lessons holding
 * tasks or sessions are left alone.
 */
async function cutLessons(ev: CalEvent): Promise<void> {
  const sameDay = eventsOnDay(await listEvents(ev.date, addDays(ev.date, 1)), ev.date);
  for (const { lesson, keep, locked } of lessonCuts(ev, sameDay)) {
    if (locked) continue;
    if (!keep.length) {
      await deleteEvent(lesson.id);
      continue;
    }
    const [first, ...rest] = keep;
    await patchEvent(lesson.id, { date: lesson.date, start: first.start, end: first.end });
    for (const piece of rest) {
      await createEvent({
        title: lesson.title,
        date: lesson.date,
        start: piece.start,
        end: piece.end,
        colorId: lesson.colorId ?? undefined,
        text: lesson.text,
        meta: { v: 1, kind: "lezione" },
      });
    }
  }
}

/** "Al posto delle lezioni" on an event: an outing, a competition, an assembly… */
export async function replaceLessons(eventId: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    await cutLessons(await readEvent(eventId));
    return null;
  });
}

/**
 * "È successo?". For a test or substitution of its own: "sì" gives its time
 * back from the lessons it overlaps (see cutLessons), "no" deletes it. Any
 * other event does the same on "sì" only when asked (`skipLessons`).
 */
export async function setOutcome(
  eventId: string,
  status: "si" | "no" | "spostato" | "ignorato",
  moveTo?: SlotInput,
  opts?: { skipLessons?: boolean },
): Promise<ActionResult<{ deleted: boolean }>> {
  return run(async () => {
    await authorize();
    const at = new Date().toISOString();
    if (status !== "spostato") {
      const ev = await readEvent(eventId);
      if (status === "no" && replacesLessons(ev)) {
        await deleteEvent(eventId);
        return { deleted: true };
      }
      if (status === "si" && (replacesLessons(ev) || opts?.skipLessons)) await cutLessons(ev);
      await updateMeta(eventId, (m) => ({ ...m, kind: m.kind ?? kindOf(ev), outcome: { status, at } }));
      return { deleted: false };
    }
    if (!moveTo) throw new Error("Indica dove è stato spostato.");
    const slot = resolveSlot(moveTo);
    const ev = await readEvent(eventId);
    await patchEvent(eventId, { date: slot.date, start: slot.start, end: slot.end }, (m) => ({
      ...m,
      kind: m.kind ?? kindOf(ev),
      periods: slot.periods,
      // A moved event is pending again: the outcome is asked once the new date passes.
      outcome: undefined,
      moves: [...(m.moves ?? []), moveOf(ev, slot, at)],
    }));
    return { deleted: false };
  });
}

export async function clearOutcome(eventId: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    await updateMeta(eventId, (m) => ({ ...m, outcome: undefined }));
    return null;
  });
}

export async function removeEvent(eventId: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const ev = await readEvent(eventId);
    if (!ev.meta?.kind) throw new Error("Puoi cancellare da qui solo gli eventi creati con Campanella.");
    await deleteEvent(eventId);
    return null;
  });
}

/* ----------------------------------------------------------------- tasks */

const TaskFieldsSchema = z.object({
  title: z.string().trim().min(1, "Scrivi un titolo.").max(200, "Il titolo è troppo lungo (al massimo 200 caratteri)."),
  subject: z.string().trim().max(80, "La materia è troppo lunga (al massimo 80 caratteri).").optional(),
  due: z.string().optional(),
  hours: z.number().min(0).max(100),
  notes: z.string().max(4000, "Le note sono troppo lunghe (al massimo 4000 caratteri).").optional(),
});
export type TaskFields = z.infer<typeof TaskFieldsSchema>;

function cleanFields(f: TaskFields) {
  const d = TaskFieldsSchema.parse(f);
  if (d.due && !isDateStr(d.due)) throw new Error("Scadenza non valida.");
  return { ...d, due: d.due || undefined, subject: d.subject || undefined, notes: d.notes?.trim() || undefined };
}

export async function newTask(fields: TaskFields, anchorEventId?: string): Promise<ActionResult<{ eventId: string; taskId: string }>> {
  return run(async () => {
    await authorize();
    const f = cleanFields(fields);
    const { eventId, task } = await createTask(f, anchorEventId);
    return { eventId, taskId: task.id };
  });
}

export async function editTask(eventId: string, taskId: string, fields: TaskFields, token?: string): Promise<ActionResult> {
  return run(async () => {
    const auth = await authorize(token);
    await requireTaskAccess(auth, taskId, eventId);
    const f = cleanFields(fields);
    await updateTask(eventId, taskId, { title: f.title, subject: f.subject, due: f.due, hours: f.hours, notes: f.notes });
    return null;
  });
}

export async function toggleTaskDone(eventId: string, taskId: string, done: boolean, token?: string): Promise<ActionResult> {
  return run(async () => {
    const auth = await authorize(token);
    await requireTaskAccess(auth, taskId, eventId);
    await updateTask(eventId, taskId, { done });
    return null;
  });
}

export async function removeTask(taskId: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const task = await loadTask(taskId);
    if (!task) throw new Error("Compito non trovato.");
    await deleteTask(task);
    return null;
  });
}

const SessionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("new"), date: z.string(), start: z.string(), hours: z.number().positive().max(12) }),
  z.object({ mode: z.literal("block"), eventId: z.string().min(1), hours: z.number().positive().max(12) }),
]);

export async function planSession(taskId: string, target: z.infer<typeof SessionSchema>, token?: string): Promise<ActionResult> {
  return run(async () => {
    const auth = await authorize(token);
    await requireTaskAccess(auth, taskId);
    const t = SessionSchema.parse(target);
    if (t.mode === "new" && (!isDateStr(t.date) || !isTimeStr(t.start))) throw new Error("Giorno o ora non validi.");
    // Title and subject come from the task itself, not from the browser.
    const task = await loadTask(taskId);
    if (!task) throw new Error("Compito non trovato.");
    await addSession(task, t);
    return null;
  });
}

export async function toggleSession(eventId: string, taskId: string, done: boolean, token?: string): Promise<ActionResult> {
  return run(async () => {
    const auth = await authorize(token);
    await requireTaskAccess(auth, taskId, eventId);
    await setSessionDone(eventId, taskId, done);
    return null;
  });
}

export async function unplanSession(eventId: string, taskId: string, token?: string): Promise<ActionResult> {
  return run(async () => {
    const auth = await authorize(token);
    await requireTaskAccess(auth, taskId, eventId);
    await removeSession(eventId, taskId);
    return null;
  });
}

export type DayEvent = Pick<CalEvent, "id" | "title" | "start" | "end" | "allDay" | "kind" | "colorId"> & { block: boolean };

/** Events of one day, for the pickers (attach a task, pick a homework block). */
export async function dayEvents(date: string, token?: string): Promise<ActionResult<DayEvent[]>> {
  return run(
    async () => {
      await authorize(token);
      if (!isDateStr(date)) throw new Error("Data non valida.");
      const events = eventsOnDay(await listEvents(date, addDays(date, 1)), date);
      return events.map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        kind: e.kind,
        colorId: e.colorId,
        block: isHomeworkBlock(e),
      }));
    },
    { after: "none" },
  );
}

/* ----------------------------------------------------------------- inbox */

export async function organizeInbox(
  ref: { id?: string; token?: string },
  fields: TaskFields,
  anchorEventId?: string,
): Promise<ActionResult<{ eventId: string; taskId: string }>> {
  return run(async () => {
    const item = ref.token ? inboxByToken(ref.token) : ref.id ? inboxById(ref.id) : null;
    if (!item) throw new Error("Elemento dell'inbox non trovato.");
    if (ref.token) writeInline();
    else await authorize();
    if (item.organized_at && item.event_id && item.task_id) return { eventId: item.event_id, taskId: item.task_id };
    const f = cleanFields(fields);
    updateInboxFields(item.id, { title: f.title, subject: f.subject ?? null, due: f.due ?? null, notes: f.notes ?? null, hours: f.hours });
    const { eventId, task } = await createTask(f, anchorEventId);
    // Organised now, like the task it became; back in the inbox if Google
    // refuses the task.
    markOrganized(item.id, eventId, task.id);
    ifSaveFails(() => unmarkOrganized(item.id));
    return { eventId, taskId: task.id };
  });
}

export async function saveInboxDraft(token: string, fields: TaskFields): Promise<ActionResult> {
  return run(async () => {
    const item = inboxByToken(token);
    if (!item) throw new Error("Link non valido.");
    const f = cleanFields(fields);
    updateInboxFields(item.id, { title: f.title, subject: f.subject ?? null, due: f.due ?? null, notes: f.notes ?? null, hours: f.hours });
    return null;
  });
}

export async function deleteInboxItem(id: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    dbDeleteInbox(id);
    return null;
  });
}

/* -------------------------------------------------------------- settings */

export async function chooseCalendar(id: string): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const cal = (await listCalendars()).find((c) => c.id === id);
    if (!cal) throw new Error("Calendario non trovato o senza permessi di scrittura.");
    setCalendar({ id: cal.id, name: cal.name, color: cal.color });
    return null;
  });
}

export async function saveSchedule(schedule: Schedule): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const parsed = ScheduleSchema.parse(schedule);
    const errors = parsed.flatMap((d, i) => (d.enabled ? validateDay(d).map((e) => `${["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"][i]}: ${e}`) : []));
    if (errors.length) throw new Error(errors.join(" "));
    setSchedule(parsed);
    return null;
  });
}

/** Read the last four weeks of lessons and propose a timetable. */
export async function proposeSchedule(): Promise<ActionResult<Schedule>> {
  return run(
    async () => {
      await authorize();
      const today = todayRome();
      const events = await listEvents(addDays(today, -28), addDays(today, 7));
      const samples = events
        .filter((e) => !e.allDay && !e.meta?.kind && (e.kind === "lezione" || e.kind === "altro"))
        .filter((e) => e.startMin >= 7 * 60 && e.endMin <= 16 * 60 && e.endMin - e.startMin <= 180)
        .map((e) => ({ weekday: weekdayOf(e.date), start: e.startMin, end: e.endMin }));
      if (samples.length === 0) throw new Error("Non ho trovato lezioni nel calendario delle ultime quattro settimane.");
      return inferSchedule(samples, getSchedule());
    },
    { after: "none" },
  );
}

export async function saveColors(colors: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    const valid = (v: string | undefined) => (v && GOOGLE_COLORS[v] ? v : undefined);
    const cur = getColors();
    setColors({
      verifica: valid(colors.verifica) ?? cur.verifica,
      evento: valid(colors.evento) ?? cur.evento,
      supplenza: valid(colors.supplenza) ?? cur.supplenza,
      sessione: valid(colors.sessione) ?? cur.sessione,
      compito: valid(colors.compito) ?? cur.compito,
    });
    return null;
  });
}

export async function disconnectGoogle(): Promise<ActionResult> {
  return run(async () => {
    await authorize();
    deleteTokens();
    forgetEvents();
    return null;
  });
}
