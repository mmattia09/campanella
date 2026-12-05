import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import type { TaskProgress } from "@/lib/event-model";
import { diffDays, formatHours, relativeDay } from "@/lib/time";

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function TaskRow({ task: t, today }: { task: TaskProgress; today: string }) {
  const late = !t.complete && diffDays(today, t.dueDate) < 0;
  return (
    <Link href={`/compiti/${encodeURIComponent(t.id)}`} className="flex items-start gap-3 px-4 py-3 active:bg-surface-2 hover:bg-surface-2">
      {t.complete ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" /> : <Circle className="mt-0.5 size-5 shrink-0 text-muted" />}
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className={`block truncate font-medium ${t.complete ? "text-muted line-through" : ""}`}>{t.title}</span>
        <span className="flex flex-wrap gap-x-2 text-[13px] text-muted">
          {t.subject && <span>{t.subject}</span>}
          <span className={late ? "font-semibold text-danger" : ""}>per {relativeDay(t.dueDate, today)}</span>
          {t.hours > 0 && (
            <span>
              {formatHours(t.doneHours)} / {formatHours(t.hours)}
              {t.remaining > 0 && !t.complete ? ` · ${formatHours(t.remaining)} da pianificare` : ""}
            </span>
          )}
        </span>
        {t.hours > 0 && !t.complete && <Progress value={t.doneHours} max={t.hours} />}
      </span>
    </Link>
  );
}
