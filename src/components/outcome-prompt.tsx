"use client";

import { useState } from "react";
import { Check, ChevronDown, EyeOff, MoveRight, Scissors, X } from "lucide-react";
import { ignoreOutcomes, replaceLessons, setOutcome } from "@/app/actions";
import type { Schedule } from "@/lib/schedule";
import { todayRome } from "@/lib/time";
import { useLeave } from "./drawer";
import { SlotPicker, initialSlot, slotToInput } from "./slot-picker";
import { toastError } from "./toast";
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
  heading = true,
  schedule,
  onDone,
  replaces = [],
  removable = false,
  leaveTo,
}: {
  eventId: string;
  title?: string;
  /** Off where the title is already shown above. */
  heading?: boolean;
  schedule: Schedule;
  onDone?: () => void;
  replaces?: string[];
  removable?: boolean;
  leaveTo?: string;
}) {
  const leave = useLeave();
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
      if (r.deleted && leaveTo) leave(leaveTo);
    });
  };

  return (
    <div className="space-y-3">
      {heading && title && <p className="font-semibold">{title}</p>}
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

/** How many rows "Da confermare" shows before folding the rest. */
const PENDING_ROWS = 3;

export type PendingOutcome = { id: string; title: string; when: string; color: string; replaces: string[]; removable: boolean };

/** "Da confermare" on Oggi: a line per event, which opens on its question. */
export function PendingOutcomes({ items, schedule }: { items: PendingOutcome[]; schedule: Schedule }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, PENDING_ROWS);
  return (
    <div className="card divide-y divide-border overflow-hidden">
      {shown.map((e) => {
        const on = open === e.id;
        return (
          <div key={e.id}>
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : e.id)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2 active:bg-surface-2"
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: e.color }} />
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${on ? "" : "truncate"}`}>{e.title}</span>
                <span className="block text-[13px] text-muted">{e.when}</span>
              </span>
              <span className={`shrink-0 text-sm font-medium text-accent ${on ? "hidden" : ""}`}>È successo?</span>
              <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${on ? "rotate-180" : ""}`} />
            </button>
            {on && (
              <div className="animate-[rise_200ms_ease-out] px-4 pb-4 pt-1">
                <OutcomePrompt eventId={e.id} title={e.title} heading={false} schedule={schedule} replaces={e.replaces} removable={e.removable} />
              </div>
            )}
          </div>
        );
      })}
      {items.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-2.5 text-sm font-medium text-accent hover:bg-surface-2 active:bg-surface-2">
          {items.length - shown.length === 1 ? "Mostrane un altro" : `Mostra gli altri ${items.length - shown.length}`}
        </button>
      )}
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
        if (confirm(`Smetto di chiedere per ${eventIds.length === 1 ? "questo evento" : `questi ${eventIds.length} eventi`}? Non cancello niente.`)) exec(() => ignoreOutcomes(eventIds), undefined, { onFail: toastError });
      }}
    >
      {pending ? <Spinner className="inline size-3.5" /> : null} {error ? "Riprova" : "Ignora tutte"}
    </button>
  );
}
