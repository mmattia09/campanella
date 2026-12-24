"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import type { ActionResult } from "@/app/actions";
import { useAction } from "./use-action";

type Toast = { message: string; error?: boolean; undo?: () => Promise<ActionResult<unknown>> };

const EVENT = "campanella:toast";
const SHOWN_MS = 6000;

/** A short message over the page, from anywhere: "Fatto · Annulla", or why something didn't work. */
export function toast(t: Toast) {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: t }));
}

export const toastError = (message: string) => toast({ message, error: true });

/**
 * Where messages show, above the tab bar: the last `toast()`, and what is
 * passed as children (CalendarSync's failed saves). The undo runs from here
 * because the row it belongs to is often gone by then.
 */
export function Toaster({ children }: { children?: ReactNode }) {
  const [item, setItem] = useState<Toast | null>(null);
  const { exec } = useAction();

  useEffect(() => {
    const show = (e: Event) => setItem({ ...(e as CustomEvent<Toast>).detail });
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  useEffect(() => {
    if (!item) return;
    const id = setTimeout(() => setItem(null), SHOWN_MS);
    return () => clearTimeout(id);
  }, [item]);

  const undo = item?.undo;
  return (
    <div data-toasts className="pointer-events-none fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md flex-col gap-2 lg:bottom-6">
      {children}
      <div role="status">
        {item && (
          <div className="card pointer-events-auto flex animate-[rise_220ms_ease-out] items-center gap-3 py-2 pl-3 pr-2 text-sm shadow-lg">
            {item.error ? <CircleAlert className="size-5 shrink-0 text-danger" /> : <CircleCheck className="size-5 shrink-0 text-ok" />}
            <span className="min-w-0 flex-1 py-1">{item.message}</span>
            {undo && (
              <button
                type="button"
                className="shrink-0 rounded-lg px-3 py-1.5 font-semibold text-accent hover:bg-surface-2 active:bg-surface-2"
                onClick={() => {
                  setItem(null);
                  exec(undo, undefined, { onFail: toastError });
                }}
              >
                Annulla
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
