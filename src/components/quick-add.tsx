"use client";

import { useState } from "react";
import { BookOpenCheck, CalendarPlus, UserRoundCog } from "lucide-react";
import { quickAdd } from "@/app/actions";
import { GOOGLE_COLORS, textOn, type ColorRoles } from "@/lib/colors";
import { dayOf, type Schedule } from "@/lib/schedule";
import { weekdayOf } from "@/lib/time";
import { OutcomePrompt } from "./outcome-prompt";
import { SlotPicker, initialSlot, slotToInput, type SlotState } from "./slot-picker";
import { useLeave } from "./drawer";
import { useAction } from "./use-action";
import { useFailedDraft } from "./use-failed-draft";
import { ErrorNote, Spinner } from "./ui";

/** Title used when none is typed: "verifica di matematica", "supplenza". */
function defaultTitle(kind: "verifica" | "evento" | "supplenza", subject: string): string {
  if (kind === "evento") return "";
  const label = kind === "verifica" ? "verifica" : "supplenza";
  return subject ? `${label} di ${subject}` : kind === "supplenza" ? label : "";
}

type Draft = { kind: "verifica" | "evento" | "supplenza"; title: string; subject: string; notes: string; slot: SlotState };

export function QuickAdd({
  schedule,
  colors,
  subjects,
  initialDate,
  initialPeriod,
  initialPeriodTo,
  initialTime,
  initialSubject,
  initialKind,
}: {
  schedule: Schedule;
  colors: ColorRoles;
  subjects: string[];
  initialDate: string;
  initialPeriod?: number;
  initialPeriodTo?: number;
  initialTime?: { start: string; end: string };
  initialSubject?: string;
  initialKind: "verifica" | "evento" | "supplenza";
}) {
  const leave = useLeave();
  const { pending, error, reconnect, exec, setError } = useAction();
  // Back after a save that didn't reach Google: as it was typed.
  const draft = useFailedDraft<Draft>();
  const [kind, setKind] = useState(draft?.data.kind ?? initialKind);
  const [title, setTitle] = useState(draft?.data.title ?? "");
  const [subject, setSubject] = useState(draft?.data.subject ?? initialSubject ?? "");
  const [notes, setNotes] = useState(draft?.data.notes ?? "");
  const [failed, setFailed] = useState(draft?.message ?? null);
  const [slot, setSlot] = useState(() => {
    if (draft) return draft.data.slot;
    const s = initialSlot(schedule, initialDate, initialPeriod);
    if (s.from != null && initialPeriodTo && initialPeriodTo > s.from && initialPeriodTo <= dayOf(schedule, weekdayOf(initialDate)).periods.length) return { ...s, to: initialPeriodTo };
    if (s.from == null && initialTime) return { ...s, mode: "orario" as const, ...initialTime };
    return s;
  });
  const [askPast, setAskPast] = useState<{ id: string; title: string; replaces: string[]; removable: boolean } | null>(null);

  if (askPast) {
    return (
      <div className="card space-y-3 p-4">
        <p className="text-sm text-muted">Aggiunto. Questo evento è già passato:</p>
        <OutcomePrompt
          eventId={askPast.id}
          title={askPast.title}
          schedule={schedule}
          replaces={askPast.replaces}
          removable={askPast.removable}
          onDone={() => setTimeout(() => leave("/calendario?data=" + slot.date), 600)} />
        <button className="btn-ghost w-full" onClick={() => leave("/calendario?data=" + slot.date)}>
          Rispondo dopo
        </button>
      </div>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = slotToInput(slot);
    if (!input) return setError("Scegli almeno un'ora.");
    const effectiveTitle = title.trim() || defaultTitle(kind, subject.trim());
    if (!effectiveTitle) return setError("Scrivi un titolo.");
    setFailed(null);
    exec(
      () => quickAdd({ kind, title: effectiveTitle, subject: subject.trim() || undefined, notes, slot: input }),
      (r) => {
        if (r.past) setAskPast({ id: r.id, title: effectiveTitle, replaces: r.replaces, removable: r.removable });
        else leave(`/calendario?vista=giorno&data=${slot.date}`);
      },
      { draft: { kind, title, subject, notes, slot } satisfies Draft },
    );
  }

  const color = GOOGLE_COLORS[colors[kind]]?.hex ?? "#888";

  return (
    // Desktop: what (left) and when (right) side by side; phones keep one column in the same order.
    <form data-wide onSubmit={submit} className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["verifica", "Verifica", BookOpenCheck],
              ["supplenza", "Supplenza", UserRoundCog],
              ["evento", "Evento", CalendarPlus],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              type="button"
              key={k}
              onClick={() => setKind(k)}
              className={`card flex flex-col items-center justify-center gap-1 py-3 text-sm font-semibold sm:flex-row sm:gap-2 sm:text-base ${kind === k ? "" : "text-muted hover:bg-surface-2"}`}
              style={kind === k ? { background: color, borderColor: color, color: textOn(color) } : undefined}
            >
              <Icon className="size-5" /> {label}
            </button>
          ))}
        </div>

        <div className="card space-y-3 p-4">
          {kind !== "evento" && (
            <label className="block">
              <span className="label">Materia</span>
              <input className="input" list="materie" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="es. matematica" autoCapitalize="none" />
              <datalist id="materie">
                {subjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
          )}
          <label className="block">
            <span className="label">Titolo{kind !== "evento" ? " (facoltativo)" : ""}</span>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === "evento" ? "es. assemblea d'istituto" : defaultTitle(kind, subject.trim()) || "es. verifica sulle derivate"}
              autoCapitalize="none"
              enterKeyHint="next"
            />
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <div className="card p-4">
          <SlotPicker schedule={schedule} value={slot} onChange={setSlot} />
        </div>

        <div className="card p-4">
          <label className="block">
            <span className="label">Note (finiscono nella descrizione dell&apos;evento)</span>
            <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Argomenti, cosa portare…" />
          </label>
        </div>

        <ErrorNote error={error ?? failed} reconnect={reconnect} />
        <button type="submit" className="btn-primary w-full py-3.5 text-base" disabled={pending}>
          {pending && <Spinner />} Aggiungi al calendario
        </button>
      </div>
    </form>
  );
}
