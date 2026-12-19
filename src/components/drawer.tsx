"use client";

import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, X } from "lucide-react";

/**
 * Pages that open in the side drawer when reached from inside the app (the
 * `@drawer` slot intercepts them); loaded directly they are full pages.
 */
const DRAWER_PATH = /^\/(evento\/[^/]+|aggiungi|compiti\/[^/]+|inbox\/[^/]+|impostazioni\/(orario|calendario))$/;
export const isDrawerPath = (path: string) => DRAWER_PATH.test(path);

const CLOSE_MS = 200;

type DrawerApi = {
  /** Slide out and go back to the page under the drawer. */
  close: () => void;
};

const DrawerContext = createContext<DrawerApi | null>(null);

/** The drawer around this component, or null on a full page. */
export function useDrawer(): DrawerApi | null {
  return useContext(DrawerContext);
}

/**
 * Where a component goes when it is done (an event deleted, a form saved): on a
 * full page to `href`, in the drawer back to the page under it.
 */
export function useLeave(): (href: string) => void {
  const drawer = useDrawer();
  const router = useRouter();
  return useCallback((href: string) => (drawer ? drawer.close() : router.push(href)), [drawer, router]);
}

/**
 * The side drawer: a sheet from the right, full screen on phones and 30rem
 * wide on desktop, over the page it was opened from. Moving between drawer
 * pages keeps it open; the arrow goes back one of them, the X (or Escape, or
 * the backdrop) closes it, going back past all of them.
 */
export function DrawerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // "__DEFAULT__" when the slot has nothing (a drawer page loaded directly is a full page).
  const segment = useSelectedLayoutSegment("drawer");
  const open = isDrawerPath(pathname) && !!segment && segment !== "__DEFAULT__" && segment !== "children";
  return open ? <DrawerPanel pathname={pathname}>{children}</DrawerPanel> : null;
}

function DrawerPanel({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  // The drawer pages visited since it opened, to know how far back "close" goes.
  const [stack, setStack] = useState<string[]>([pathname]);
  if (stack.at(-1) !== pathname) {
    setStack(stack.at(-2) === pathname ? stack.slice(0, -1) : [...stack, pathname]);
  }
  const depth = stack.length;

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => window.history.go(-depth), CLOSE_MS);
  }, [depth]);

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

  // A new page in the drawer starts at its top.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <DrawerContext.Provider value={{ close }}>
      <div className="fixed inset-0 z-40" role="dialog" aria-modal="true">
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
          <div className="flex items-center justify-between px-2 pt-2">
            {stack.length > 1 ? (
              <button type="button" onClick={() => router.back()} className="flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-sm font-medium text-muted hover:bg-surface-2 active:bg-surface-2">
                <ChevronLeft className="size-5" /> Indietro
              </button>
            ) : (
              <span />
            )}
            <button type="button" onClick={close} className="rounded-full p-2 text-muted hover:bg-surface-2 active:bg-surface-2" aria-label="Chiudi">
              <X className="size-5" />
            </button>
          </div>
          <div ref={body} data-drawer-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 has-[[data-drawer-bar]]:pb-0">
            {children}
          </div>
        </div>
      </div>
    </DrawerContext.Provider>
  );
}
