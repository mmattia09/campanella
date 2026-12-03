"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions";

/** Pending + error state around a server action. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState(false);

  function exec<T>(fn: () => Promise<ActionResult<T>>, onOk?: (data: T) => void) {
    setError(null);
    setReconnect(false);
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) onOk?.(r.data);
        else {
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
