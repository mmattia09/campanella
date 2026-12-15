"use client";

import { useState } from "react";
import { BookOpenCheck, CalendarPlus, UserRoundCog } from "lucide-react";
import { quickAdd } from "@/app/actions";
import { GOOGLE_COLORS, textOn, type ColorRoles } from "@/lib/colors";
import { dayOf, type Schedule } from "@/lib/schedule";
import { weekdayOf } from "@/lib/time";
import { OutcomePrompt } from "./outcome-prompt";
import { SlotPicker, describeSlot, initialSlot, slotToInput, type SlotState } from "./slot-picker";
import { useDrawer, useLeave } from "./drawer";
import { useAction } from "./use-action";
import { useFailedDraft } from "./use-failed-draft";
import { ErrorNote, Spinner, StepTitle, SubjectTag } from "./ui";

/** Title used when none is typed: "verifica di matematica", "supplenza". */
function defaultTitle(kind: "verifica" | "evento" | "supplenza", subject: string): string {
  if (kind === "evento") return "";
  const label = kind === "verifica" ? "verifica" : "supplenza";
  return subject ? `${label} di ${subject}` : kind === "supplenza" ? label : "";
}

const KINDS = [
  ["verifica", "Verifica", "compito in classe, interrogazione", BookOpenCheck],
  ["supplenza", "Supplenza", "un'ora con un altro prof", UserRoundCog],
  ["evento", "Evento", "gita, assemblea, colloquio", CalendarPlus],
] as const;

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
  const [showNotes, setShowNotes] = useState(!!notes);
  const inDrawer = !!useDrawer();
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
  const typedTitle = title.trim() || defaultTitle(kind, subject.trim());
  const ready = !!slotToInput(slot) && !!typedTitle;

  return (
    // One column in the drawer; two (what | when) on a wide page. Decided by the room it has.
    <form data-wide onSubmit={submit} className="@container">
      <div className="space-y-5 @3xl:grid @3xl:grid-cols-2 @3xl:items-start @3xl:gap-6 @3xl:space-y-0">
        <div className="space-y-5">
          <section>
            <StepTitle n={1}>Cosa</StepTitle>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(([k, label, hint, Icon]) => {
                const on = kind === k;
                return (
                  <button
                    type="button"
                    key={k}
                    onClick={() => setKind(k)}
                    aria-pressed={on}
                    className={`card flex flex-col items-start gap-1 p-3 text-left transition active:scale-[0.98] ${on ? "shadow-sm" : "hover:border-muted"}`}
                    style={on ? { background: color, borderColor: color, color: textOn(color) } : undefined}
                  >
                    <Icon className="size-5" />
                    <span className="text-[15px] font-semibold leading-tight">{label}</span>
                    <span className={`text-[11px] leading-tight ${on ? "opacity-85" : "text-muted"}`}>{hint}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <StepTitle n={2}>{kind === "evento" ? "Titolo" : "Materia e titolo"}</StepTitle>
            <div className="card space-y-3 p-4">
              {kind !== "evento" && (
                <div>
                  {subjects.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {subjects.map((s) => {
                        const on = s.toLowerCase() === subject.trim().toLowerCase();
                        return (
                          <button
                            type="button"
                            key={s}
                            onClick={() => setSubject(on ? "" : s)}
                            aria-pressed={on}
                            className={`rounded-lg transition active:scale-95 ${on ? "ring-2 ring-accent ring-offset-1 ring-offset-surface" : "opacity-80 hover:opacity-100"}`}
                          >
                            <SubjectTag subject={s} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input
                    className="input"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={subjects.length ? "o scrivi un'altra materia" : "Materia, es. matematica"}
                    aria-label="Materia"
                    autoCapitalize="none"
                  />
                </div>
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
              {showNotes ? (
                <label className="block animate-[rise_200ms_ease-out]">
                  <span className="label">Note (finiscono nella descrizione dell&apos;evento)</span>
                  <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Argomenti, cosa portare…" autoFocus={!notes} />
                </label>
              ) : (
                <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => setShowNotes(true)}>
                  + Aggiungi note
                </button>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section>
            <StepTitle n={3}>Quando</StepTitle>
            <div className="card p-4">
              <SlotPicker schedule={schedule} value={slot} onChange={setSlot} />
            </div>
          </section>

          <div className={`space-y-3 ${inDrawer ? "sticky bottom-0 -mx-4 border-t border-border bg-bg/95 px-4 pb-1 pt-3 backdrop-blur" : ""}`}>
            <ErrorNote error={error ?? failed} reconnect={reconnect} />
            <p className="flex items-center gap-2 truncate px-1 text-sm text-muted" aria-live="polite">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
              <span className="truncate">
                <span className="font-semibold text-text">{typedTitle || "Senza titolo"}</span> · {describeSlot(schedule, slot)}
              </span>
            </p>
            <button type="submit" className="btn-primary w-full py-3.5 text-base" disabled={pending || !ready}>
              {pending && <Spinner />} Aggiungi al calendario
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
