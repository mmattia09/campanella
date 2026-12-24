"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, RefreshCw, X } from "lucide-react";
import { forceSync, showLatest } from "@/app/actions";
import { goBackTo, here, pendingSaves, SAVES_EVENT, SEEN_EVENT, settleSave, type Save } from "./saves";
import { toastError } from "./toast";
import { useAction } from "./use-action";

type SyncAnswer = {
  version: number;
  changed: boolean;
  pending: string[];
  failed: { batch: string; message: string; reconnect: boolean }[];
};

type Failure = { batch: string; message: string; reconnect: boolean };

/** While a save is on its way to Google, ask about it this often. */
const SAVE_POLL = 700;
/** How long a form may take to go on to the next page after its save. */
const EARLY_MS = 2000;

/**
 * Pages open at once from the browser's cache (or the server's snapshot);
 * after each navigation, and when the app comes back to the foreground, this
 * asks the server to check Google Calendar. Only if something changed does
 * the page re-render.
 *
 * It also follows the saves still on their way to Google (saves.ts). Nothing
 * shows while they go through; one that fails is reported here, and the form
 * that started it, if it had one, is opened again with what was typed.
 */
export function CalendarSync({ version }: { version: number }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const router = useRouter();
  const seen = useRef(version);
  const [failures, setFailures] = useState<Failure[]>([]);
  // One check at a time; asks made meanwhile run once it is done.
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  // On the way back to a form whose save failed: until it is open, the page
  // being left is not refreshed (it may show what never got saved, and a
  // refresh would cut the way back short).
  const leaving = useRef<{ to: string; until: number } | null>(null);

  useEffect(() => {
    seen.current = version;
  }, [version]);

  useEffect(() => {
    const saw = (e: Event) => {
      const v = (e as CustomEvent<number>).detail;
      if (typeof v === "number" && v > seen.current) seen.current = v;
    };
    window.addEventListener(SEEN_EVENT, saw);
    return () => window.removeEventListener(SEEN_EVENT, saw);
  }, []);

  // A save that failed before its form had gone on to the next page: opened
  // again as soon as that page takes over.
  const early = useRef<{ save: Save; until: number } | null>(null);

  const reopen = useCallback(
    (save: Save) => {
      leaving.current = { to: save.returnTo, until: Date.now() + 5000 };
      goBackTo(save, router);
    },
    [router],
  );

  /** Ask the server; returns the saves that failed. */
  const check = useCallback(async (): Promise<Failure[]> => {
    if (document.visibilityState !== "visible") return [];
    const saves = pendingSaves();
    const batches = saves.map((s) => s.batch).join(",");
    let r: SyncAnswer | null = null;
    try {
      const res = await fetch(`/api/sync?seen=${seen.current}${batches ? `&batches=${batches}` : ""}`, { cache: "no-store" });
      r = res.ok ? ((await res.json()) as SyncAnswer) : null;
    } catch {
      // Offline: the next navigation or return to the app asks again.
    }
    if (!r) return [];
    const failed: Failure[] = [];
    let back: Save | null = null;
    for (const save of saves) {
      if (r.pending.includes(save.batch)) continue;
      const f = r.failed.find((x) => x.batch === save.batch);
      if (settleSave(save, f?.message ?? null)) {
        if (save.returnTo !== here()) back = save;
        else early.current = { save, until: Date.now() + EARLY_MS };
      }
      if (f) failed.push(f);
    }
    if (back) {
      reopen(back);
      return failed;
    }
    if (leaving.current) {
      if (here() !== leaving.current.to && Date.now() < leaving.current.until) return failed;
      leaving.current = null;
    }
    if (early.current) {
      // A refresh now would get in the way of the page that is about to open
      // (Next then adds it to the history where it should replace the form).
      if (Date.now() < early.current.until) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => window.dispatchEvent(new Event(SAVES_EVENT)), EARLY_MS);
        return failed;
      }
      early.current = null;
    }
    if (r.changed) {
      showLatest()
        .then((x) => {
          if (x.ok) seen.current = r.version;
        })
        .catch(() => {});
    } else seen.current = r.version;
    window.clearTimeout(timer.current);
    if (r.pending.length) timer.current = window.setTimeout(() => window.dispatchEvent(new Event(SAVES_EVENT)), SAVE_POLL);
    return failed;
  }, [reopen]);

  const report = useCallback(async () => {
    if (busy.current) return void (again.current = true);
    busy.current = true;
    try {
      const failed = await check();
      if (failed.length) setFailures((list) => [...list.filter((x) => !failed.some((f) => f.batch === x.batch)), ...failed]);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        window.dispatchEvent(new Event(SAVES_EVENT));
      }
    }
  }, [check]);

  useEffect(() => {
    const e = early.current;
    if (e && e.save.returnTo !== here()) {
      early.current = null;
      if (Date.now() < e.until) reopen(e.save);
    }
    void report();
  }, [path, search, report, reopen]);

  useEffect(() => {
    const run = () => void report();
    document.addEventListener("visibilitychange", run);
    window.addEventListener(SAVES_EVENT, run);
    return () => {
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener(SAVES_EVENT, run);
      window.clearTimeout(timer.current);
    };
  }, [report]);

  if (!failures.length) return null;
  return (
    <div role="alert" className="pointer-events-auto space-y-2">
      {failures.map((f) => (
        <div key={f.batch} className="card flex animate-[rise_220ms_ease-out] items-start gap-3 border-danger/40 p-3 shadow-lg">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">Non salvato su Google Calendar</p>
            <p className="text-muted">{f.message}</p>
            {f.reconnect && (
              <a href="/api/auth/login" className="mt-1 inline-block font-medium text-accent underline">
                Ricollega Google
              </a>
            )}
          </div>
          <button
            type="button"
            aria-label="Chiudi"
            className="-m-1 rounded-full p-1 text-muted hover:bg-surface-2"
            onClick={() => setFailures((list) => list.filter((x) => x.batch !== f.batch))}
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** "Aggiorna": read Google Calendar now, whatever the cache holds. */
export function RefreshButton({ label = false }: { label?: boolean }) {
  const { pending, error, exec } = useAction();
  return (
    <button
      type="button"
      onClick={() => exec(() => forceSync(), undefined, { onFail: toastError })}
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
