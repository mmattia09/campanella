"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarPlus, Check, Link2, Minus, Plus, Trash2, X } from "lucide-react";
import {
  dayEvents,
  editTask,
  newTask,
  organizeInbox,
  planSession,
  removeTask,
  toggleTaskDone,
  unplanSession,
  type DayEvent,
  type TaskFields,
} from "@/app/actions";
import { colorHex } from "@/lib/colors";
import type { TaskProgress } from "@/lib/event-model";
import { dayOf, exitOf, type Schedule } from "@/lib/schedule";
import { addDays, diffDays, formatDateShort, formatHours, relativeDay, todayRome, weekdayOf, type DateStr } from "@/lib/time";
import { SessionCheck } from "./event-actions";
import { useLeave } from "./drawer";
import { useFailedDraft } from "./use-failed-draft";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

/* ------------------------------------------------------------ fields */

export function HoursStepper({ value, onChange, min = 0, max = 20 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const step = (d: number) => onChange(Math.min(max, Math.max(min, Math.round((value + d) * 4) / 4)));
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="btn-secondary size-11 p-0" onClick={() => step(-0.25)} aria-label="Meno un quarto d'ora">
        <Minus className="size-4" />
      </button>
      <span className="min-w-16 text-center text-lg font-semibold tabular-nums">{formatHours(value)}</span>
      <button type="button" className="btn-secondary size-11 p-0" onClick={() => step(0.25)} aria-label="Più un quarto d'ora">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export function TaskFieldsForm({ value, onChange, subjects }: { value: TaskFields; onChange: (v: TaskFields) => void; subjects: string[] }) {
  const today = todayRome();
  const quick = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, n));
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Cosa c&apos;è da fare</span>
        <input className="input" value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} placeholder="es. esercizi pag. 112 n. 4–9" autoCapitalize="none" />
      </label>
      <label className="block">
        <span className="label">Materia</span>
        <input className="input" list="materie-compiti" value={value.subject ?? ""} onChange={(e) => onChange({ ...value, subject: e.target.value })} placeholder="es. matematica" autoCapitalize="none" />
        <datalist id="materie-compiti">
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <div>
        <span className="label">Scadenza</span>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {quick.map((d) => (
            <button type="button" key={d} onClick={() => onChange({ ...value, due: d })} className={`chip shrink-0 ${value.due === d ? "chip-on" : ""}`}>
              {d === addDays(today, 1) ? "Domani" : formatDateShort(d)}
            </button>
          ))}
        </div>
        <input type="date" className="input mt-2" value={value.due ?? ""} onChange={(e) => onChange({ ...value, due: e.target.value })} />
      </div>
      <div>
        <span className="label">Ore stimate</span>
        <HoursStepper value={value.hours} onChange={(hours) => onChange({ ...value, hours })} />
      </div>
      <label className="block">
        <span className="label">Note</span>
        <textarea className="input min-h-16" value={value.notes ?? ""} onChange={(e) => onChange({ ...value, notes: e.target.value })} />
      </label>
    </div>
  );
}

/* ------------------------------------------------------------ pickers */

function useDayEvents(date: DateStr | null, token?: string) {
  const [state, setState] = useState<{ date: string; events: DayEvent[] | null; error: string | null }>({ date: "", events: null, error: null });
  useEffect(() => {
    if (!date) return;
    let alive = true;
    dayEvents(date, token)
      .then((r) => alive && setState({ date, events: r.ok ? r.data : [], error: r.ok ? null : r.message }))
      .catch(() => alive && setState({ date, events: [], error: "Connessione persa." }));
    return () => {
      alive = false;
    };
  }, [date, token]);
  const loading = !!date && state.date !== date;
  return { events: loading ? null : state.events, error: loading ? null : state.error, loading };
}

function DayChips({ value, onChange, days = 10 }: { value: DateStr; onChange: (d: DateStr) => void; days?: number }) {
  const today = todayRome();
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {Array.from({ length: days }, (_, i) => addDays(today, i)).map((d) => (
        <button type="button" key={d} onClick={() => onChange(d)} className={`chip shrink-0 ${value === d ? "chip-on" : ""}`}>
          {d === today ? "Oggi" : d === addDays(today, 1) ? "Domani" : formatDateShort(d)}
        </button>
      ))}
    </div>
  );
}

export type Anchor = { mode: "new" } | { mode: "event"; eventId: string; label: string };

/** Where the task is stored: its own all-day event on the due date, or an existing event. */
export function AnchorPicker({ value, onChange, due, token }: { value: Anchor; onChange: (a: Anchor) => void; due?: string; token?: string }) {
  const [date, setDate] = useState<DateStr>(due || todayRome());
  const { events, error, loading } = useDayEvents(value.mode === "event" ? date : null, token);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onChange({ mode: "new" })} className={`chip flex-col gap-0.5 rounded-xl py-2.5 ${value.mode === "new" ? "chip-on" : ""}`}>
          <CalendarPlus className="size-4" /> Nel giorno di scadenza
        </button>
        <button
          type="button"
          onClick={() => onChange(value.mode === "event" ? value : { mode: "event", eventId: "", label: "" })}
          className={`chip flex-col gap-0.5 rounded-xl py-2.5 ${value.mode === "event" ? "chip-on" : ""}`}
        >
          <Link2 className="size-4" /> Su un evento
        </button>
      </div>
      {value.mode === "event" && (
        <div className="space-y-2">
          <DayChips value={date} onChange={setDate} days={14} />
          <input type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner /> Leggo il calendario…
            </p>
          )}
          <ErrorNote error={error} />
          {events && events.length === 0 && !error && <p className="text-sm text-muted">Nessun evento in questo giorno.</p>}
          <div className="space-y-1.5">
            {events?.map((e) => (
              <button
                type="button"
                key={e.id}
                onClick={() => onChange({ mode: "event", eventId: e.id, label: `${e.title} · ${formatDateShort(date)}` })}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left ${value.eventId === e.id ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorHex(e.colorId, "#7986cb") }} />
                <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                <span className="text-sm text-muted">{e.start ? `${e.start}` : "giornata"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ create */

/** What a task form keeps until its save reaches Google. */
type TaskDraft = { fields: TaskFields; anchor: Anchor };

export function NewTaskForm({
  subjects,
  anchorEvent,
  initialDue,
  initialSubject,
}: {
  subjects: string[];
  anchorEvent?: { id: string; label: string };
  initialDue?: string;
  initialSubject?: string;
}) {
  const router = useRouter();
  const { pending, error, reconnect, exec, setError } = useAction();
  // Back after a save that didn't reach Google: as it was typed.
  const draft = useFailedDraft<TaskDraft>();
  const [failed, setFailed] = useState(draft?.message ?? null);
  const [fields, setFields] = useState<TaskFields>(
    draft?.data.fields ?? { title: "", subject: initialSubject ?? "", due: initialDue ?? addDays(todayRome(), 1), hours: 1, notes: "" },
  );
  const [anchor, setAnchor] = useState<Anchor>(
    draft?.data.anchor ?? (anchorEvent ? { mode: "event", eventId: anchorEvent.id, label: anchorEvent.label } : { mode: "new" }),
  );

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (anchor.mode === "event" && !anchor.eventId) return setError("Scegli l'evento a cui agganciare il compito.");
    setFailed(null);
    exec(
      () => newTask(fields, anchor.mode === "event" ? anchor.eventId : undefined),
      (r) => router.push(`/compiti/${encodeURIComponent(r.taskId)}`),
      { draft: { fields, anchor } satisfies TaskDraft },
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="card p-4">
        <TaskFieldsForm value={fields} onChange={setFields} subjects={subjects} />
      </div>
      <div className="card space-y-2 p-4">
        <span className="label">Dove lo segno</span>
        {anchorEvent && anchor.mode === "event" && anchor.eventId === anchorEvent.id ? (
          <p className="text-sm">
            Su <strong>{anchorEvent.label}</strong>{" "}
            <button type="button" className="text-accent underline" onClick={() => setAnchor({ mode: "new" })}>
              cambia
            </button>
          </p>
        ) : (
          <AnchorPicker value={anchor} onChange={setAnchor} due={fields.due} />
        )}
      </div>
      <ErrorNote error={error ?? failed} reconnect={reconnect} />
      <button className="btn-primary w-full py-3.5 text-base" disabled={pending}>
        {pending && <Spinner />} Crea compito
      </button>
    </form>
  );
}

/* ------------------------------------------------------------ organise (inbox) */

export function OrganizeForm({ token, inboxId, initial, subjects }: { token?: string; inboxId?: string; initial: TaskFields; subjects: string[] }) {
  const router = useRouter();
  const { pending, error, reconnect, exec, setError } = useAction();
  const draft = useFailedDraft<TaskDraft>();
  const [failed, setFailed] = useState(draft?.message ?? null);
  const [fields, setFields] = useState<TaskFields>(draft?.data.fields ?? initial);
  const [anchor, setAnchor] = useState<Anchor>(draft?.data.anchor ?? { mode: "new" });

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (anchor.mode === "new" && !fields.due) return setError("Scegli una scadenza o aggancialo a un evento.");
    if (anchor.mode === "event" && !anchor.eventId) return setError("Scegli l'evento a cui agganciare il compito.");
    setFailed(null);
    exec(
      () => organizeInbox({ token, id: inboxId }, fields, anchor.mode === "event" ? anchor.eventId : undefined),
      // The organise link stays valid: it turns into the task page for planning.
      (r) => (token ? router.refresh() : router.push(`/compiti/${encodeURIComponent(r.taskId)}`)),
      { draft: { fields, anchor } satisfies TaskDraft },
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="card p-4">
        <TaskFieldsForm value={fields} onChange={setFields} subjects={subjects} />
      </div>
      <div className="card space-y-2 p-4">
        <span className="label">Dove lo segno</span>
        <AnchorPicker value={anchor} onChange={setAnchor} due={fields.due} token={token} />
      </div>
      <ErrorNote error={error ?? failed} reconnect={reconnect} />
      <button className="btn-primary w-full py-3.5 text-base" disabled={pending}>
        {pending && <Spinner />} Salva nel calendario
      </button>
    </form>
  );
}

/* ------------------------------------------------------------ sessions */

export function SessionList({ task, token }: { task: TaskProgress; token?: string }) {
  const today = todayRome();
  const { pending, exec, error } = useAction();
  if (task.sessions.length === 0) return <p className="px-4 py-3 text-sm text-muted">Nessuna sessione pianificata.</p>;
  return (
    <>
      {task.sessions.map((s) => (
        <div key={s.eventId} className="flex items-center gap-3 px-4 py-3">
          <SessionCheck eventId={s.eventId} taskId={task.id} done={!!s.done} token={token} />
          <span className="min-w-0 flex-1">
            <span className={`block font-medium first-letter:uppercase ${s.done ? "text-muted line-through" : ""}`}>
              {relativeDay(s.date, today)}
              {s.start ? ` · ${s.start}` : ""}
            </span>
            <span className="block truncate text-[13px] text-muted">{s.eventTitle}</span>
          </span>
          <span className="text-sm font-medium tabular-nums">{formatHours(s.hours)}</span>
          <button
            aria-label="Togli sessione"
            className="rounded-full p-1.5 text-muted active:bg-surface-2 hover:bg-surface-2"
            disabled={pending}
            onClick={() => exec(() => unplanSession(s.eventId, task.id, token))}
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
      {error && <div className="px-4 pb-3"><ErrorNote error={error} /></div>}
    </>
  );
}

/**
 * Add a session: pick a day, then either an existing "compiti" block of that
 * day or a new event at a chosen time, and how many hours.
 */
export function SessionPlanner({ task, schedule, token }: { task: TaskProgress; schedule: Schedule; token?: string }) {
  const { pending, error, reconnect, exec } = useAction();
  const today = todayRome();
  const [date, setDate] = useState<DateStr>(today);
  const [hours, setHours] = useState(Math.min(Math.max(task.remaining, 0.25), 2));
  const [blockId, setBlockId] = useState<string | null>(null);
  const day = dayOf(schedule, weekdayOf(date));
  const afterSchool = day.enabled ? exitOf(day) : null;
  const [start, setStart] = useState("15:00");
  const { events, loading } = useDayEvents(date, token);
  const blocks = events?.filter((e) => e.block) ?? [];

  function chooseDate(d: DateStr) {
    setDate(d);
    setBlockId(null);
    const dd = dayOf(schedule, weekdayOf(d));
    const exit = dd.enabled ? exitOf(dd) : null;
    if (exit) {
      const [h, m] = exit.split(":").map(Number);
      const t = Math.max(15 * 60, h * 60 + m + 90);
      setStart(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
    }
  }

  function add() {
    exec(() =>
      planSession(task.id, blockId ? { mode: "block", eventId: blockId, hours } : { mode: "new", date, start, hours }, token),
    () => setHours(0.5));
  }

  return (
    <div className="space-y-3">
      <div>
        <span className="label">Giorno</span>
        <DayChips value={date} onChange={chooseDate} days={Math.max(3, Math.min(21, 1 + Math.max(0, diffDays(today, task.dueDate))))} />
      </div>
      <div>
        <span className="label">Quando</span>
        {loading && (
          <p className="flex items-center gap-2 py-1 text-sm text-muted">
            <Spinner /> Cerco i blocchi compiti…
          </p>
        )}
        <div className="space-y-1.5">
          {blocks.map((b) => (
            <button
              type="button"
              key={b.id}
              onClick={() => setBlockId(b.id)}
              className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left ${blockId === b.id ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorHex(b.colorId, "#33b679") }} />
              <span className="min-w-0 flex-1 truncate font-medium">{b.title}</span>
              <span className="text-sm text-muted">
                {b.start}–{b.end}
              </span>
            </button>
          ))}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setBlockId(null)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${blockId === null ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
          >
            <span className="flex-1 font-medium">Nuova sessione alle</span>
            <input type="time" className="input w-28 py-1.5" value={start} onChange={(e) => { setStart(e.target.value); setBlockId(null); }} />
          </div>
          {afterSchool && <p className="px-1 text-xs text-muted">Quel giorno la scuola finisce alle {afterSchool}.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="label">Ore</span>
          <HoursStepper value={hours} onChange={setHours} min={0.25} max={8} />
        </div>
        <button type="button" className="btn-primary" disabled={pending} onClick={add}>
          {pending ? <Spinner /> : <Plus className="size-4" />} Aggiungi
        </button>
      </div>
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}

/* ------------------------------------------------------------ edit / done / delete */

export function TaskControls({ task, subjects, token }: { task: TaskProgress; subjects: string[]; token?: string }) {
  const leave = useLeave();
  const { pending, error, reconnect, exec } = useAction();
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<TaskFields>({ title: task.title, subject: task.subject ?? "", due: task.due ?? task.dueDate, hours: task.hours, notes: task.notes ?? "" });

  return (
    <div className="space-y-3">
      {editing ? (
        <div className="card space-y-3 p-4">
          <TaskFieldsForm value={fields} onChange={setFields} subjects={subjects} />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-secondary" onClick={() => setEditing(false)}>
              Annulla
            </button>
            <button className="btn-primary" disabled={pending} onClick={() => exec(() => editTask(task.eventId, task.id, fields, token), () => setEditing(false))}>
              {pending && <Spinner />} Salva
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" disabled={pending} onClick={() => exec(() => toggleTaskDone(task.eventId, task.id, !task.done, token))}>
            {pending ? <Spinner /> : <Check className="size-4" />} {task.done ? "Riapri" : "Fatto"}
          </button>
          <button className="btn-secondary" onClick={() => setEditing(true)}>
            Modifica
          </button>
        </div>
      )}
      {!token && !editing && (
        <button
          className="btn-ghost w-full text-danger"
          disabled={pending}
          onClick={() => {
            if (confirm("Eliminare il compito e le sue sessioni dal calendario?")) exec(() => removeTask(task.id), () => leave("/compiti"));
          }}
        >
          <Trash2 className="size-4" /> Elimina compito
        </button>
      )}
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}
