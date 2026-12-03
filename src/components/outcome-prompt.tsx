"use client";

import { useState } from "react";
import { Check, MoveRight, X } from "lucide-react";
import { setOutcome } from "@/app/actions";
import type { Schedule } from "@/lib/schedule";
import { todayRome } from "@/lib/time";
import { SlotPicker, initialSlot, slotToInput } from "./slot-picker";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

/** "È successo?" — yes, no, or moved (to a new slot). */
export function OutcomePrompt({ eventId, title, when, schedule, onDone }: { eventId: string; title?: string; when?: string; schedule: Schedule; onDone?: () => void }) {
  const { pending, error, reconnect, exec } = useAction();
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState(() => initialSlot(schedule, todayRome()));
  const [done, setDone] = useState<string | null>(null);

  if (done) return <p className="px-1 py-2 text-sm text-muted">Segnato: {done}.</p>;

  const answer = (status: "si" | "no") =>
    exec(() => setOutcome(eventId, status), () => {
      setDone(status === "si" ? "è successo" : "non è successo");
      onDone?.();
    });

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
