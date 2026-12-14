"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { forceSync, showLatest } from "@/app/actions";
import { useAction } from "./use-action";

/**
 * Pages open at once from the browser's cache (or the server's snapshot);
 * after each navigation, and when the app comes back to the foreground, this
 * asks the server to check Google Calendar. Only if something changed does
 * the page re-render.
 */
export function CalendarSync({ version }: { version: number }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const seen = useRef(version);

  useEffect(() => {
    seen.current = version;
  }, [version]);

  useEffect(() => {
    let alive = true;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/sync?seen=${seen.current}`, { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<{ version: number; changed: boolean }>) : null))
        .then((r) => {
          if (!alive || !r) return;
          if (!r.changed) return void (seen.current = r.version);
          showLatest()
            .then((x) => {
              if (x.ok) seen.current = r.version;
            })
            .catch(() => {});
        })
        .catch(() => {});
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", check);
    };
  }, [path, search]);

  return null;
}

/** "Aggiorna": read Google Calendar now, whatever the cache holds. */
export function RefreshButton({ label = false }: { label?: boolean }) {
  const { pending, error, exec } = useAction();
  return (
    <button
      type="button"
      onClick={() => exec(() => forceSync())}
      disabled={pending}
      title={error ?? "Aggiorna da Google Calendar"}
      aria-label="Aggiorna"
      className={
        label
          ? `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition hover:bg-surface-2 hover:text-text ${error ? "text-danger" : "text-muted"}`
          : `rounded-full p-2 active:bg-surface-2 hover:bg-surface-2 ${error ? "text-danger" : "text-muted"}`
      }
    >
      <RefreshCw className={`size-5 ${pending ? "animate-spin" : ""}`} strokeWidth={label ? 1.8 : 2} />
      {label && <span>{pending ? "Aggiorno…" : error ? "Non aggiornato" : "Aggiorna"}</span>}
    </button>
  );
}
