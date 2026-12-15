import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { subjectColor } from "@/lib/colors";

export function ErrorNote({ error, reconnect }: { error: string | null; reconnect?: boolean }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p>{error}</p>
        {reconnect && (
          <a href="/api/auth/login" className="font-semibold underline">
            Ricollega Google
          </a>
        )}
      </div>
    </div>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} aria-hidden />;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3 px-1">
      <div className="min-w-0">
        <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted">{children}</p>;
}

export function LinkRow({ href, children, right }: { href: string; children: ReactNode; right?: ReactNode }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-surface-2 hover:bg-surface-2">
      <span className="min-w-0">{children}</span>
      {right}
    </Link>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} />;
}

/** A subject as a coloured tag, the same colour wherever it appears. */
export function SubjectTag({ subject, size = "md" }: { subject: string; size?: "sm" | "md" }) {
  return (
    <span
      className={`subject-tag inline-block max-w-full shrink-0 truncate rounded-md border font-semibold ${
        size === "sm" ? "px-1 py-px text-[10px] leading-tight lg:text-[11px]" : "px-2 py-0.5 text-[13px] leading-snug"
      }`}
      style={{ "--c": subjectColor(subject) } as React.CSSProperties}
    >
      {subject.charAt(0).toUpperCase() + subject.slice(1)}
    </span>
  );
}

/** A numbered step's heading in a form: "① Giorno". */
export function StepTitle({ n, children, right }: { n: number; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-muted">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] text-text">{n}</span>
      <span className="flex-1">{children}</span>
      {right}
    </div>
  );
}
