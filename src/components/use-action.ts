"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions";
import { currentEntry, here, SEEN_EVENT, trackSave } from "./saves";

/**
 * Pending + error state around a server action. Actions answer before their
 * Google writes are done (src/lib/writes.ts): the batch they return is
 * followed by CalendarSync, which reports a failure. `draft` is the form's
 * state, kept until the save is through, so a failure can bring it back;
 * `replaced` when `onOk` puts another page in the form's place in the history
 * (useReplace). `onFail` for the places with no room to show
 * `error`.
 */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState(false);

  function exec<T>(fn: () => Promise<ActionResult<T>>, onOk?: (data: T) => void, opts?: { draft?: unknown; replaced?: boolean; onFail?: (message: string) => void }) {
    setError(null);
    setReconnect(false);
    const from = here();
    const entry = currentEntry();
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          if (r.version !== undefined) window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail: r.version }));
          if (r.batch) trackSave({ batch: r.batch, returnTo: from, entry, replaced: opts?.replaced }, opts?.draft);
          onOk?.(r.data);
        } else {
          setError(r.message);
          opts?.onFail?.(r.message);
          setReconnect(r.kind === "reconnect");
        }
      } catch {
        const message = "Connessione persa: controlla la rete e riprova.";
        setError(message);
        opts?.onFail?.(message);
      }
    });
  }

  return { pending, error, reconnect, exec, setError };
}
