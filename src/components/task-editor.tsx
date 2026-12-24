"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarPlus, Check, Link2, Minus, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  dayEvents,
  editTask,
  newTask,
  organizeInbox,
  removeTask,
  toggleTaskDone,
  unplanSession,
  type DayEvent,
  type TaskFields,
} from "@/app/actions";
import { colorHex } from "@/lib/colors";
import type { TaskProgress } from "@/lib/event-model";
import { addDays, formatDateShort, formatHours, relativeDay, todayRome, WEEKDAYS_SHORT, weekdayOf, type DateStr } from "@/lib/time";
import { SessionCheck } from "./event-actions";
import { useLeave, useReplace } from "./drawer";
import { FormBar, ResumedNote } from "./form-bar";
import { DayPicker } from "./slot-picker";
import { SubjectPicker } from "./subject-picker";
import { useFailedDraft } from "./use-failed-draft";
import { useKeepTyped, useKeptDraft } from "./use-kept-draft";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";
import { Progress } from "./task-row";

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
  const [showNotes, setShowNotes] = useState(!!value.notes);
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="label">Cosa c&apos;è da fare</span>
        <input className="input" value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} placeholder="es. esercizi pag. 112 n. 4–9" autoCapitalize="none" />
      </label>
      <div>
        <span className="label">Materia</span>
        <SubjectPicker value={value.subject ?? ""} onChange={(subject) => onChange({ ...value, subject })} subjects={subjects} />
      </div>
      <div>
        <span className="label">Scadenza</span>
        <DayPicker value={value.due || undefined} onChange={(due) => onChange({ ...value, due })} first={addDays(todayRome(), 1)} />
      </div>
      <div>
        <span className="label">Ore stimate</span>
        <HoursStepper value={value.hours} onChange={(hours) => onChange({ ...value, hours })} />
      </div>
      {showNotes ? (
        <label className="block">
          <span className="label">Note</span>
          <textarea className="input min-h-16" value={value.notes ?? ""} onChange={(e) => onChange({ ...value, notes: e.target.value })} autoFocus={!value.notes} />
        </label>
      ) : (
        <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => setShowNotes(true)}>
          + Aggiungi note
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ pickers */

export function useDayEvents(date: DateStr | null, token?: string) {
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

type NewTaskProps = {
  subjects: string[];
  anchorEvent?: { id: string; label: string };
  initialTitle?: string;
  initialDue?: string;
  initialSubject?: string;
};

/** The form, started afresh by "Ricomincia". */
export function NewTaskForm(props: NewTaskProps) {
  const [round, setRound] = useState(0);
  return <NewTask key={round} {...props} onReset={() => setRound(round + 1)} />;
}

/** What a task form says at its end: the task in a line, and what it still needs. */
function taskBar(fields: TaskFields, anchor: Anchor) {
  const missing = !fields.title.trim()
    ? "Scrivi cosa c'è da fare"
    : anchor.mode === "event" && !anchor.eventId
      ? "Scegli l'evento"
      : anchor.mode === "new" && !fields.due
        ? "Scegli la scadenza"
        : null;
  const detail = [fields.due && `per ${relativeDay(fields.due)}`, fields.hours > 0 && formatHours(fields.hours)].filter(Boolean).join(" · ");
  return { title: fields.title.trim() || "Senza titolo", detail, missing };
}

function NewTask({ subjects, anchorEvent, initialTitle, initialDue, initialSubject, onReset }: NewTaskProps & { onReset: () => void }) {
  const replace = useReplace();
  const { pending, error, reconnect, exec } = useAction();
  // Back after a save that didn't reach Google, or after closing the form without saving: as it was typed.
  const failedDraft = useFailedDraft<TaskDraft>();
  const { kept, keep } = useKeptDraft<TaskDraft>();
  const draft = failedDraft?.data ?? kept;
  const [resumed, setResumed] = useState(!failedDraft && !!kept);
  const [failed, setFailed] = useState(failedDraft?.message ?? null);
  const [fields, setFields] = useState<TaskFields>(
    draft?.fields ?? { title: initialTitle ?? "", subject: initialSubject ?? "", due: initialDue ?? addDays(todayRome(), 1), hours: 1, notes: "" },
  );
  const [anchor, setAnchor] = useState<Anchor>(
    draft?.anchor ?? (anchorEvent ? { mode: "event", eventId: anchorEvent.id, label: anchorEvent.label } : { mode: "new" }),
  );
  useKeepTyped<TaskDraft>(keep, { fields, anchor }, fields.title.trim() !== (initialTitle ?? "") || !!fields.notes?.trim());

  function save(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    exec(
      () => newTask(fields, anchor.mode === "event" ? anchor.eventId : undefined),
      (r) => {
        keep(null);
        replace(`/compiti/${encodeURIComponent(r.taskId)}`);
      },
      { draft: { fields, anchor } satisfies TaskDraft, replaced: true },
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {resumed && (
        <ResumedNote
          onReset={() => {
            keep(null);
            setResumed(false);
            onReset();
          }}
        />
      )}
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
      <FormBar {...taskBar(fields, anchor)} label="Crea compito" pending={pending} error={error ?? failed} reconnect={reconnect} />
    </form>
  );
}

/* ------------------------------------------------------------ organise (inbox) */

export function OrganizeForm({ token, inboxId, initial, subjects }: { token?: string; inboxId?: string; initial: TaskFields; subjects: string[] }) {
  const router = useRouter();
  const replace = useReplace();
  const { pending, error, reconnect, exec } = useAction();
  const failedDraft = useFailedDraft<TaskDraft>();
  const { kept, keep } = useKeptDraft<TaskDraft>();
  const draft = failedDraft?.data ?? kept;
  const [failed, setFailed] = useState(failedDraft?.message ?? null);
  const [fields, setFields] = useState<TaskFields>(draft?.fields ?? initial);
  const [anchor, setAnchor] = useState<Anchor>(draft?.anchor ?? { mode: "new" });
  useKeepTyped<TaskDraft>(keep, { fields, anchor }, JSON.stringify(fields) !== JSON.stringify(initial));

  function save(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    exec(
      () => organizeInbox({ token, id: inboxId }, fields, anchor.mode === "event" ? anchor.eventId : undefined),
      // The organise link stays valid: it turns into the task page for planning.
      (r) => {
        keep(null);
        if (token) router.refresh();
        else replace(`/compiti/${encodeURIComponent(r.taskId)}`);
      },
      { draft: { fields, anchor } satisfies TaskDraft, replaced: true },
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
      <FormBar {...taskBar(fields, anchor)} label="Salva nel calendario" pending={pending} error={error ?? failed} reconnect={reconnect} />
    </form>
  );
}

/* ------------------------------------------------------------ sessions */

export function SessionList({ task, token }: { task: TaskProgress; token?: string }) {
  const today = todayRome();
  const { pending, exec, error } = useAction();
  if (task.sessions.length === 0) return <p className="px-4 py-4 text-sm text-muted">Nessuna sessione ancora: pianifica la prima.</p>;
  return (
    <>
      {task.sessions.map((s) => {
        const late = !s.done && s.past;
        return (
          <div key={s.eventId} className="flex items-center gap-3 px-4 py-2.5">
            <SessionCheck eventId={s.eventId} taskId={task.id} done={!!s.done} token={token} />
            <span className={`flex w-11 shrink-0 flex-col items-center rounded-lg py-0.5 ${s.date === today ? "bg-accent-soft text-accent" : "bg-surface-2"}`}>
              <span className="text-[10px] font-semibold uppercase leading-tight">{WEEKDAYS_SHORT[weekdayOf(s.date) - 1]}</span>
              <span className="text-[15px] font-bold leading-tight tabular-nums">{Number(s.date.slice(8))}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block font-medium tabular-nums ${s.done ? "text-muted line-through" : ""}`}>
                {s.start ? `${s.start}–${s.end}` : relativeDay(s.date, today)}
                <span className="font-normal text-muted"> · {formatHours(s.hours)}</span>
              </span>
              <span className={`block truncate text-[13px] ${late ? "text-danger" : "text-muted"}`}>{late ? "Passata: fatta?" : s.eventTitle}</span>
            </span>
            <button
              aria-label="Togli sessione"
              title="Togli sessione"
              className="rounded-full p-1.5 text-muted transition hover:bg-surface-2 hover:text-danger active:bg-surface-2"
              disabled={pending}
              onClick={() => exec(() => unplanSession(s.eventId, task.id, token))}
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
      {error && <div className="px-4 pb-3"><ErrorNote error={error} /></div>}
    </>
  );
}

/* ------------------------------------------------------------ edit / done / delete */

/** Progress, done / edit / delete: the top of a task's page. */
export function TaskControls({ task, subjects, token }: { task: TaskProgress; subjects: string[]; token?: string }) {
  const leave = useLeave();
  const { pending, error, reconnect, exec } = useAction();
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<TaskFields>({ title: task.title, subject: task.subject ?? "", due: task.due ?? task.dueDate, hours: task.hours, notes: task.notes ?? "" });

  if (editing) {
    return (
      <div className="card animate-[rise_200ms_ease-out] space-y-3 p-4">
        <TaskFieldsForm value={fields} onChange={setFields} subjects={subjects} />
        <ErrorNote error={error} reconnect={reconnect} />
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={() => setEditing(false)}>
            Annulla
          </button>
          <button className="btn-primary" disabled={pending || !fields.title.trim()} onClick={() => exec(() => editTask(task.eventId, task.id, fields, token), () => setEditing(false))}>
            {pending && <Spinner />} Salva
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      {task.hours > 0 && (
        <div className="space-y-2 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[15px] font-semibold tabular-nums">
              {formatHours(task.doneHours)} <span className="font-normal text-muted">fatte su</span> {formatHours(task.hours)}
            </span>
            <span className={`text-sm ${task.remaining > 0 && !task.complete ? "font-medium text-accent" : "text-muted"}`}>
              {task.complete ? "completato" : task.remaining > 0 ? `${formatHours(task.remaining)} da pianificare` : "tutto pianificato"}
            </span>
          </div>
          <Progress value={task.doneHours} planned={task.planned} max={task.hours} />
        </div>
      )}
      <div className={`flex gap-2 p-2 ${task.hours > 0 ? "border-t border-border" : ""}`}>
        <button
          className={`btn flex-1 ${task.done ? "border border-border bg-surface hover:bg-surface-2" : "bg-ok/15 text-ok hover:bg-ok/25"}`}
          disabled={pending}
          onClick={() => exec(() => toggleTaskDone(task.eventId, task.id, !task.done, token))}
        >
          {pending ? <Spinner /> : <Check className="size-4" strokeWidth={2.5} />} {task.done ? "Riapri" : "Segna fatto"}
        </button>
        <button className="btn-secondary flex-1" onClick={() => setEditing(true)}>
          <Pencil className="size-4" /> Modifica
        </button>
        {!token && (
          <button
            className="btn-ghost px-3 hover:text-danger"
            disabled={pending}
            aria-label="Elimina compito"
            title="Elimina compito"
            onClick={() => {
              if (confirm("Eliminare il compito e le sue sessioni dal calendario?")) exec(() => removeTask(task.id), () => leave("/compiti"));
            }}
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>
      {error && (
        <div className="px-4 pb-3">
          <ErrorNote error={error} reconnect={reconnect} />
        </div>
      )}
    </div>
  );
}
