"use client";

import { useState } from "react";
import { BookOpenCheck, CalendarPlus, Mic, UserRoundCog } from "lucide-react";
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

export type AddKind = "verifica" | "interrogazione" | "evento" | "supplenza";

/** Title used when none is typed: "verifica di matematica", "supplenza". */
function defaultTitle(kind: AddKind, subject: string): string {
  if (kind === "evento") return "";
  return subject ? `${kind} di ${subject}` : kind === "supplenza" ? kind : "";
}

const KINDS = [
  ["verifica", "Verifica", "scritta o pratica", BookOpenCheck],
  ["interrogazione", "Interrogazione", "orale", Mic],
  ["supplenza", "Supplenza", "un altro prof", UserRoundCog],
  ["evento", "Evento", "gita, assemblea…", CalendarPlus],
] as const;

type Draft = { kind: AddKind; title: string; subject: string; notes: string; slot: SlotState };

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
  initialKind: AddKind;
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

  const color = GOOGLE_COLORS[colors[kind === "interrogazione" ? "verifica" : kind]]?.hex ?? "#888";
  const typedTitle = title.trim() || defaultTitle(kind, subject.trim());
  const ready = !!slotToInput(slot) && !!typedTitle;

  return (
    // One column in the drawer; two (what | when) on a wide page. Decided by the room it has.
    <form data-wide onSubmit={submit} className="@container">
      <div className="space-y-5 @3xl:grid @3xl:grid-cols-2 @3xl:grid-rows-[auto_1fr] @3xl:items-start @3xl:gap-6 @3xl:space-y-0">
        <div className="space-y-5 @3xl:row-span-2">
          <section>
            <StepTitle n={1}>Cosa</StepTitle>
            <div className="grid grid-cols-2 gap-2">
              {KINDS.map(([k, label, hint, Icon]) => {
                const on = kind === k;
                return (
                  <button
                    type="button"
                    key={k}
                    onClick={() => setKind(k)}
                    aria-pressed={on}
                    className={`card flex items-center gap-2.5 p-3 text-left transition active:scale-[0.98] ${on ? "shadow-sm" : "hover:border-muted"}`}
                    style={on ? { background: color, borderColor: color, color: textOn(color) } : undefined}
                  >
                    <Icon className="size-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold leading-tight">{label}</span>
                      <span className={`block text-[11px] leading-tight ${on ? "opacity-85" : "text-muted"}`}>{hint}</span>
                    </span>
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
                    <div className="mb-3 flex flex-wrap gap-2">
                      {subjects.map((s) => {
                        const on = s.toLowerCase() === subject.trim().toLowerCase();
                        return (
                          <button
                            type="button"
                            key={s}
                            onClick={() => setSubject(on ? "" : s)}
                            aria-pressed={on}
                            className={`flex max-w-full rounded-md transition active:scale-95 ${on ? "ring-2 ring-accent ring-offset-1 ring-offset-surface" : "opacity-80 hover:opacity-100"}`}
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
                  placeholder={kind === "evento" ? "es. assemblea d'istituto" : defaultTitle(kind, subject.trim()) || (kind === "interrogazione" ? "es. interrogazione sul Rinascimento" : "es. verifica sulle derivate")}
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

        <section>
          <StepTitle n={3}>Quando</StepTitle>
          <div className="card p-4">
            <SlotPicker schedule={schedule} value={slot} onChange={setSlot} />
          </div>
        </section>

        {/* In the drawer the bar stays at the very bottom, whatever the step in view: data-drawer-bar
            takes away the drawer's bottom padding, where the form would show through under it. */}
        <div
          data-drawer-bar={inDrawer || undefined}
          className={`space-y-3 @3xl:col-start-2 ${inDrawer ? "sticky bottom-0 z-10 -mx-4 border-t border-border bg-bg px-4 pb-2 pt-3" : ""}`}
        >
          <ErrorNote error={error ?? failed} reconnect={reconnect} />
          <div className="flex items-start gap-2 px-1 text-sm" aria-live="polite">
            <span className="mt-[5px] size-2.5 shrink-0 rounded-full" style={{ background: color }} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{typedTitle || "Senza titolo"}</p>
              <p className="text-muted">{describeSlot(schedule, slot)}</p>
            </div>
          </div>
          <button type="submit" className="btn-primary w-full py-3.5 text-base" disabled={pending || !ready}>
            {pending && <Spinner />} Aggiungi al calendario
          </button>
        </div>
      </div>
    </form>
  );
}
