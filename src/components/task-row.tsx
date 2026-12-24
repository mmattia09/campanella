"use client";

import Link from "next/link";
import { useOptimistic } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { toggleTaskDone } from "@/app/actions";
import { describeHours, type TaskProgress } from "@/lib/event-model";
import { diffDays, relativeDay } from "@/lib/time";
import { toast, toastError } from "./toast";
import { useAction } from "./use-action";
import { SubjectTag } from "./ui";

/** Hours done, in full colour, over the hours planned in sessions, lighter. */
export function Progress({ value, planned = 0, max }: { value: number; planned?: number; max: number }) {
  const pct = (n: number) => `${max > 0 ? Math.min(100, (n / max) * 100) : 0}%`;
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className="absolute inset-y-0 left-0 rounded-full bg-ok/35 transition-all" style={{ width: pct(planned) }} />
      <div className="absolute inset-y-0 left-0 rounded-full bg-ok transition-all" style={{ width: pct(value) }} />
    </div>
  );
}

/**
 * Done / not done from the circle, shown at once. Past the action's answer
 * the page shows the server's copy, which has the change before Google does;
 * if Google then refuses it, the next sync puts the page back. Marked done, a
 * task may leave the list it was in: the message that follows can undo it.
 */
export function useTaskToggle(t: TaskProgress) {
  const { pending, error, exec } = useAction();
  const [complete, setComplete] = useOptimistic(t.complete);
  const toggle = () => {
    const next = !complete;
    exec(
      () => {
        setComplete(next);
        return toggleTaskDone(t.eventId, t.id, next);
      },
      () => next && toast({ message: `Fatto: ${t.title}`, undo: () => toggleTaskDone(t.eventId, t.id, false) }),
      { onFail: toastError },
    );
  };
  return { complete, toggle, pending, error };
}

/**
 * A task in a list: the circle marks it done (or not) at once, the rest opens
 * it. `showDue` is off where the list is already grouped by day.
 */
export function TaskRow({ task: t, today, showDue = true }: { task: TaskProgress; today: string; showDue?: boolean }) {
  const { complete, toggle, pending, error } = useTaskToggle(t);
  const late = !complete && diffDays(today, t.dueDate) < 0;

  return (
    <div className="flex items-start">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={complete}
        aria-label={complete ? `Segna «${t.title}» come da fare` : `Segna «${t.title}» come fatto`}
        title={error ?? undefined}
        className="shrink-0 py-3 pl-4 pr-1 transition active:scale-90"
      >
        {complete ? <CheckCircle2 className="size-6 animate-[pop_250ms_ease-out] text-ok" /> : <Circle className={`size-6 ${error ? "text-danger" : "text-muted hover:text-ok"}`} />}
      </button>
      <Link href={`/compiti/${encodeURIComponent(t.id)}`} className="min-w-0 flex-1 space-y-1.5 py-3 pl-2 pr-4 transition-colors active:bg-surface-2 hover:bg-surface-2">
        <span className="flex min-w-0 items-center gap-2">
          {t.subject && <SubjectTag subject={t.subject} />}
          <span className={`min-w-0 truncate font-medium transition-colors ${complete ? "text-muted line-through" : ""}`}>{t.title}</span>
        </span>
        <span className="flex flex-wrap gap-x-2 text-[13px] text-muted">
          {(showDue || late) && <span className={late ? "font-semibold text-danger" : ""}>per {relativeDay(t.dueDate, today)}</span>}
          {t.hours > 0 && !complete && <span>{describeHours(t)}</span>}
        </span>
        {t.planned > 0 && t.hours > 0 && !complete && <Progress value={t.doneHours} planned={t.planned} max={t.hours} />}
      </Link>
    </div>
  );
}

/** A task due on a calendar day: the circle marks it done, the title opens it. */
export function TaskChip({ task: t, compact = false }: { task: TaskProgress; compact?: boolean }) {
  const { complete, toggle, pending, error } = useTaskToggle(t);
  const size = compact ? "size-3.5" : "size-4";
  return (
    <div className={`flex min-w-0 items-center rounded-md border border-border bg-surface ${compact ? "text-[10px] md:text-xs" : "text-[13px]"}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={complete}
        aria-label={complete ? `Segna «${t.title}» come da fare` : `Segna «${t.title}» come fatto`}
        title={error ?? undefined}
        className={`shrink-0 ${compact ? "py-1 pl-1 pr-0.5" : "py-1 pl-1.5 pr-1"} pointer-coarse:py-2 pointer-coarse:pl-2.5 pointer-coarse:pr-2`}
      >
        {complete ? <CheckCircle2 className={`${size} animate-[pop_250ms_ease-out] text-ok`} /> : <Circle className={`${size} ${error ? "text-danger" : "text-muted"}`} />}
      </button>
      <Link href={`/compiti/${encodeURIComponent(t.id)}`} className={`min-w-0 flex-1 truncate py-1 pr-1.5 font-medium ${complete ? "text-muted line-through" : ""}`}>
        {t.subject && !compact ? <span className="text-muted">{t.subject}: </span> : null}
        {t.title}
      </Link>
    </div>
  );
}
