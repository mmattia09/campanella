"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { editEvent } from "@/app/actions";
import type { Schedule } from "@/lib/schedule";
import { here, peekFailedDraft } from "./saves";
import { SlotPicker, eventSlot, slotToInput, type SlotState } from "./slot-picker";
import { SubjectPicker } from "./subject-picker";
import { useAction } from "./use-action";
import { useFailedDraft } from "./use-failed-draft";
import { ErrorNote, Spinner } from "./ui";

type Editable = {
  id: string;
  title: string;
  subject: string;
  notes: string;
  date: string;
  start: string | null;
  end: string | null;
  periods: number[];
};
type Draft = { title: string; subject: string; notes: string; slot: SlotState };

/**
 * "Modifica" on a test, substitution or event: title, subject, when and
 * notes. Only what changed is sent, so the rest stays as it is on Google
 * Calendar (a formatted description, an event of several days).
 */
export function EventEditor({ event, schedule, subjects, withSubject }: { event: Editable; schedule: Schedule; subjects: string[]; withSubject: boolean }) {
  const { pending, error, reconnect, exec } = useAction();
  const failed = useFailedDraft<Draft>();
  const [message, setMessage] = useState(failed?.message ?? null);
  const [draft, setDraft] = useState<Draft | null>(failed?.data ?? null);

  const asIs = (): Draft => ({ title: event.title, subject: event.subject, notes: event.notes, slot: eventSlot(schedule, event) });

  if (!draft) {
    return (
      <button
        type="button"
        className="btn-secondary w-full"
        onClick={() => {
          // A save that failed while this page stayed open left its draft behind.
          const lost = peekFailedDraft<Draft>(here());
          setMessage(lost?.message ?? null);
          setDraft(lost?.data ?? asIs());
        }}
      >
        <Pencil className="size-4" /> Modifica
      </button>
    );
  }

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const input = slotToInput(draft.slot);

  /** A title that ends with the subject ("verifica di storia") follows it. */
  function setSubject(subject: string) {
    const [old, title] = [draft!.subject.trim(), draft!.title];
    const follows = !!old && !!subject.trim() && title.toLowerCase().endsWith(` ${old.toLowerCase()}`);
    set({ subject, title: follows ? title.slice(0, title.length - old.length) + subject.trim().toLowerCase() : title });
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !input) return;
    const before = asIs();
    const moved = JSON.stringify(input) !== JSON.stringify(slotToInput(before.slot));
    setMessage(null);
    exec(
      () =>
        editEvent(event.id, {
          title: draft.title,
          subject: draft.subject,
          notes: draft.notes !== before.notes ? draft.notes : undefined,
          slot: moved ? input : undefined,
        }),
      () => setDraft(null),
      { draft },
    );
  }

  return (
    <form onSubmit={save} className="card animate-[rise_200ms_ease-out] space-y-4 p-4">
      <label className="block">
        <span className="label">Titolo</span>
        <input className="input" value={draft.title} onChange={(e) => set({ title: e.target.value })} autoCapitalize="none" />
      </label>
      {withSubject && (
        <div>
          <span className="label">Materia</span>
          <SubjectPicker value={draft.subject} onChange={setSubject} subjects={subjects} />
        </div>
      )}
      <div>
        <span className="label">Quando</span>
        <SlotPicker schedule={schedule} value={draft.slot} onChange={(slot) => set({ slot })} />
      </div>
      <label className="block">
        <span className="label">Note</span>
        <textarea className="input min-h-20" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Argomenti, cosa portare…" />
      </label>
      <ErrorNote error={error ?? message} reconnect={reconnect} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary" onClick={() => setDraft(null)}>
          Annulla
        </button>
        <button className="btn-primary" disabled={pending || !input || !draft.title.trim()}>
          {pending && <Spinner />} {!draft.title.trim() ? "Scrivi un titolo" : !input ? "Scegli l'ora" : "Salva"}
        </button>
      </div>
    </form>
  );
}
