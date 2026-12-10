"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

const CLOSE_MS = 200;

/**
 * Side panel over the current page: a sheet sliding in from the right,
 * full screen on phones, 30rem wide on desktop. Closing goes back in history,
 * which is also what the browser's back button and swipe do.
 */
export function Drawer({ children }: { children: React.ReactNode }) {
  // A parallel-route slot keeps its last content on a client navigation to a
  // page it doesn't match: hide the drawer once the URL is no longer an event.
  if (!usePathname().startsWith("/evento/")) return null;
  return <DrawerPanel>{children}</DrawerPanel>;
}

function DrawerPanel({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => router.back(), CLOSE_MS);
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = overflow;
    };
  }, [close]);

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Evento">
      <div
        className={`absolute inset-0 bg-black/40 ${closing ? "animate-[fade-out_200ms_ease-in_forwards]" : "animate-[fade-in_200ms_ease-out]"}`}
        onClick={close}
        aria-hidden
      />
      <div
        ref={panel}
        tabIndex={-1}
        className={`pt-safe pb-safe absolute inset-y-0 right-0 flex w-full flex-col bg-bg shadow-2xl outline-none lg:w-[30rem] lg:border-l lg:border-border ${
          closing ? "animate-[drawer-out_200ms_ease-in_forwards]" : "animate-[drawer-in_260ms_cubic-bezier(0.2,0.8,0.2,1)]"
        }`}
      >
        <div className="flex items-center justify-end px-3 pt-3">
          <button type="button" onClick={close} className="rounded-full p-2 text-muted hover:bg-surface-2 active:bg-surface-2" aria-label="Chiudi">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8">{children}</div>
      </div>
    </div>
  );
}
