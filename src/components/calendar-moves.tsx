"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** A swipe is this long, mostly sideways, and doesn't start where the system's own back gesture does. */
const SWIPE_PX = 60;
const EDGE_PX = 24;

/** The calendar's grid, moved with a sideways swipe or the arrow keys. */
export function CalendarMoves({ prev, next, children }: { prev: string; next: string; children: ReactNode }) {
  const router = useRouter();
  const from = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (document.querySelector("[role=dialog]") || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      router.push(e.key === "ArrowLeft" ? prev : next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, prev, next]);

  return (
    <div
      onTouchStart={(e) => {
        const t = e.touches[0];
        const edge = t.clientX < EDGE_PX || t.clientX > window.innerWidth - EDGE_PX;
        from.current = e.touches.length === 1 && !edge ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = from.current;
        from.current = null;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) router.push(dx > 0 ? prev : next);
      }}
    >
      {children}
    </div>
  );
}
