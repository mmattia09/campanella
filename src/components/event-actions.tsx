"use client";

import { Check, Trash2, Undo2 } from "lucide-react";
import { clearOutcome, removeEvent, toggleSession } from "@/app/actions";
import { useLeave } from "./drawer";
import { toastError } from "./toast";
import { useAction } from "./use-action";
import { ErrorNote, Spinner } from "./ui";

export function DeleteEventButton({ eventId, date }: { eventId: string; date: string }) {
  const leave = useLeave();
  const { pending, error, reconnect, exec } = useAction();
  return (
    <div className="space-y-2">
      <button
        className="btn-danger w-full"
        disabled={pending}
        onClick={() => {
          if (confirm("Eliminare questo evento da Google Calendar?")) exec(() => removeEvent(eventId), () => leave(`/calendario?data=${date}`));
        }}
      >
        {pending ? <Spinner /> : <Trash2 className="size-4" />} Elimina evento
      </button>
      <ErrorNote error={error} reconnect={reconnect} />
    </div>
  );
}

export function ChangeOutcomeButton({ eventId }: { eventId: string }) {
  const { pending, error, exec } = useAction();
  return (
    <>
      <button className="btn-ghost px-2 py-1 text-sm" disabled={pending} onClick={() => exec(() => clearOutcome(eventId))}>
        {pending ? <Spinner /> : <Undo2 className="size-4" />} Cambia
      </button>
      <ErrorNote error={error} />
    </>
  );
}

export function SessionCheck({ eventId, taskId, done, token }: { eventId: string; taskId: string; done: boolean; token?: string }) {
  const { pending, exec } = useAction();
  return (
      <button
        aria-label={done ? "Segna come da fare" : "Segna come fatta"}
        disabled={pending}
        onClick={() => exec(() => toggleSession(eventId, taskId, !done, token), undefined, { onFail: toastError })}
        className={`relative flex size-7 shrink-0 before:absolute before:-inset-2 items-center justify-center rounded-full border-2 ${done ? "border-ok bg-ok text-white" : "border-border"}`}
      >
        {pending ? <Spinner className="size-3.5" /> : done ? <Check className="size-4" strokeWidth={3} /> : null}
      </button>
  );
}
