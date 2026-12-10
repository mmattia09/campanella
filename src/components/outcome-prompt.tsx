"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, EyeOff, MoveRight, Scissors, X } from "lucide-react";
import { ignoreOutcomes, replaceLessons, setOutcome } from "@/app/actions";
import type { Schedule } from "@/lib/schedule";
import { todayRome } from "@/lib/time";
import { SlotPicker, initialSlot, slotToInput } from "./slot-picker";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

/** The confirmation before lessons are shortened, split or deleted. */
function confirmCuts(lessons: string[]): boolean {
  return confirm(`Aggiorno le lezioni su Google Calendar, solo in questo giorno (le altre settimane restano):\n\n• ${lessons.join("\n• ")}`);
}

/**
 * "È successo?" — yes, no, or moved (to a new slot). `replaces` describes the
 * lessons the event overlaps. For a test or substitution of its own
 * (`removable`) "sì" gives their time back and "no" deletes it, after a
 * confirmation; any other event gets "Sì, al posto delle lezioni" for that.
 * `leaveTo` is where to go once the event is gone.
 */
export function OutcomePrompt({
  eventId,
  title,
  when,
  schedule,
  onDone,
  replaces = [],
  removable = false,
  leaveTo,
}: {
  eventId: string;
  title?: string;
  when?: string;
  schedule: Schedule;
  onDone?: () => void;
  replaces?: string[];
  removable?: boolean;
  leaveTo?: string;
}) {
  const router = useRouter();
  const { pending, error, reconnect, exec } = useAction();
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState(() => initialSlot(schedule, todayRome()));
  const [done, setDone] = useState<string | null>(null);

  if (done) return <p className="px-1 py-2 text-sm text-muted">Segnato: {done}.</p>;

  const ignore = () =>
    exec(() => setOutcome(eventId, "ignorato"), () => {
      setDone("ignorato");
      onDone?.();
    });

  const answer = (status: "si" | "no", skipLessons = false) => {
    if (status === "si" && (removable || skipLessons) && replaces.length && !confirmCuts(replaces)) return;
    if (status === "no" && removable && !confirm(`Non è successo: elimino ${title ? `«${title}»` : "questo evento"} da Google Calendar?`)) return;
    exec(() => setOutcome(eventId, status, undefined, { skipLessons }), (r) => {
      setDone(r.deleted ? "non è successo, eliminato" : status === "si" ? (skipLessons ? "è successo, al posto delle lezioni" : "è successo") : "non è successo");
      onDone?.();
      if (r.deleted && leaveTo) router.push(leaveTo);
    });
  };

  return (
    <div className="space-y-3">
      {title && (
        <div>
          <p className="font-semibold">{title}</p>
          {when && <p className="text-sm text-muted">{when}</p>}
        </div>
      )}
      <p className="text-sm">È successo?</p>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-secondary px-2" disabled={pending} onClick={() => answer("si")}>
          <Check className="size-4 text-ok" /> Sì
        </button>
        <button className="btn-secondary px-2" disabled={pending} onClick={() => answer("no")}>
          <X className="size-4 text-danger" /> No
        </button>
        <button className={`btn-secondary px-2 ${moving ? "border-accent" : ""}`} disabled={pending} onClick={() => setMoving((m) => !m)}>
          <MoveRight className="size-4" /> Spostato
        </button>
      </div>
      {!moving && !removable && replaces.length > 0 && (
        <button type="button" className="btn-secondary w-full" disabled={pending} onClick={() => answer("si", true)}>
          <Scissors className="size-4" /> Sì, al posto delle lezioni
        </button>
      )}
      {!moving && (
        <button type="button" className="btn-ghost w-full py-1.5 text-sm" disabled={pending} onClick={ignore}>
          <EyeOff className="size-4" /> Ignora, non chiederlo più
        </button>
      )}
      {moving && (
        <div className="space-y-3 rounded-xl bg-surface-2 p-3">
          <SlotPicker schedule={schedule} value={slot} onChange={setSlot} />
          <button
            className="btn-primary w-full"
            disabled={pending || !slotToInput(slot)}
            onClick={() => {
              const input = slotToInput(slot);
              if (input)
                exec(() => setOutcome(eventId, "spostato", input), () => {
                  setDone("spostato");
                  onDone?.();
                });
            }}
          >
            {pending && <Spinner />} Sposta qui
          </button>
        </div>
      )}
      {pending && !moving && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Salvo su Google Calendar…
        </p>
      )}
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}

/** On an event that took the place of lessons (an outing, a competition): free their time. */
export function ReplaceLessonsButton({ eventId, lessons }: { eventId: string; lessons: string[] }) {
  const { pending, error, reconnect, exec } = useAction();
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Si sovrappone a {lessons.length === 1 ? "una lezione" : `${lessons.length} lezioni`}.</p>
      <button type="button" className="btn-secondary w-full" disabled={pending} onClick={() => confirmCuts(lessons) && exec(() => replaceLessons(eventId))}>
        {pending ? <Spinner /> : <Scissors className="size-4" />} Al posto delle lezioni
      </button>
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}

/** "Ignora tutte" next to the list of events waiting for an answer. */
export function IgnoreAllButton({ eventIds }: { eventIds: string[] }) {
  const { pending, error, exec } = useAction();
  return (
    <button
      type="button"
      className={`text-[13px] font-medium ${error ? "text-danger" : "text-accent"} disabled:opacity-50`}
      disabled={pending}
      title={error ?? undefined}
      onClick={() => {
        if (confirm(`Smetto di chiedere per ${eventIds.length === 1 ? "questo evento" : `questi ${eventIds.length} eventi`}? Non cancello niente.`)) exec(() => ignoreOutcomes(eventIds));
      }}
    >
      {pending ? <Spinner className="inline size-3.5" /> : null} {error ? "Riprova" : "Ignora tutte"}
    </button>
  );
}
