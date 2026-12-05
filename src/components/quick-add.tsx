"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpenCheck, CalendarPlus, UserRoundCog } from "lucide-react";
import { quickAdd } from "@/app/actions";
import { GOOGLE_COLORS, textOn, type ColorRoles } from "@/lib/colors";
import type { Schedule } from "@/lib/schedule";
import { OutcomePrompt } from "./outcome-prompt";
import { SlotPicker, initialSlot, slotToInput } from "./slot-picker";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

export function QuickAdd({
  schedule,
  colors,
  subjects,
  initialDate,
  initialPeriod,
  initialKind,
}: {
  schedule: Schedule;
  colors: ColorRoles;
  subjects: string[];
  initialDate: string;
  initialPeriod?: number;
  initialKind: "verifica" | "evento" | "supplenza";
}) {
  const router = useRouter();
  const { pending, error, reconnect, exec, setError } = useAction();
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [notes, setNotes] = useState("");
  const [slot, setSlot] = useState(() => initialSlot(schedule, initialDate, initialPeriod));
  const [askPast, setAskPast] = useState<{ id: string; title: string } | null>(null);

  if (askPast) {
    return (
      <div className="card space-y-3 p-4">
        <p className="text-sm text-muted">Aggiunto. Questo evento è già passato:</p>
        <OutcomePrompt eventId={askPast.id} title={askPast.title} schedule={schedule} onDone={() => setTimeout(() => router.push("/calendario?data=" + slot.date), 600)} />
        <button className="btn-ghost w-full" onClick={() => router.push("/calendario?data=" + slot.date)}>
          Rispondo dopo
        </button>
      </div>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = slotToInput(slot);
    if (!input) return setError("Scegli almeno un'ora.");
    const effectiveTitle = title.trim() || (kind !== "evento" ? (subject ? `${kind} ${subject}` : kind === "supplenza" ? "supplenza" : "") : "");
    if (!effectiveTitle) return setError("Scrivi un titolo.");
    exec(
      () => quickAdd({ kind, title: effectiveTitle, subject: subject.trim() || undefined, notes, slot: input }),
      (r) => {
        if (r.past) setAskPast({ id: r.id, title: effectiveTitle });
        else router.push(`/calendario?vista=giorno&data=${slot.date}`);
      },
    );
  }

  const color = GOOGLE_COLORS[colors[kind]]?.hex ?? "#888";

  return (
    <form onSubmit={submit} className="space-y-4">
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
            <input className="input" list="materie" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="es. Matematica" autoCapitalize="words" />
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
            placeholder={
              kind === "evento" ? "es. Assemblea d'istituto" : subject ? `${kind} ${subject}` : kind === "verifica" ? "es. Verifica sulle derivate" : "supplenza"
            }
            enterKeyHint="next"
          />
        </label>
      </div>

      <div className="card p-4">
        <SlotPicker schedule={schedule} value={slot} onChange={setSlot} />
      </div>

      <div className="card p-4">
        <label className="block">
          <span className="label">Note (finiscono nella descrizione dell&apos;evento)</span>
          <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Argomenti, cosa portare…" />
        </label>
      </div>

      <ErrorNote error={error} reconnect={reconnect} />
      <button type="submit" className="btn-primary w-full py-3.5 text-base" disabled={pending}>
        {pending && <Spinner />} Aggiungi al calendario
      </button>
    </form>
  );
}
