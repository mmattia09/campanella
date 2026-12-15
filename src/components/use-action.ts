"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions";
import { currentEntry, here, SEEN_EVENT, trackSave } from "./saves";

/**
 * Pending + error state around a server action. Actions answer before their
 * Google writes are done (src/lib/writes.ts): the batch they return is
 * followed by CalendarSync, which reports a failure. `draft` is the form's
 * state, kept until the save is through, so a failure can bring it back.
 */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState(false);

  function exec<T>(fn: () => Promise<ActionResult<T>>, onOk?: (data: T) => void, opts?: { draft?: unknown }) {
    setError(null);
    setReconnect(false);
    const from = here();
    const entry = currentEntry();
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          if (r.version !== undefined) window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail: r.version }));
          if (r.batch) trackSave(r.batch, from, entry, opts?.draft);
          onOk?.(r.data);
        } else {
          setError(r.message);
          setReconnect(r.kind === "reconnect");
        }
      } catch {
        setError("Connessione persa: controlla la rete e riprova.");
      }
    });
  }

  return { pending, error, reconnect, exec, setError };
}
