"use client";

import { useDrawer } from "./drawer";
import { ErrorNote, Spinner } from "./ui";

/**
 * The end of a form: what is about to be saved and the button to do it. While
 * something is `missing` the button says what ("Scegli l'ora"). In the drawer
 * it stays at the very bottom, whatever part of the form is in view:
 * data-drawer-bar takes away the drawer's bottom padding, where the form would
 * show through under it. It must be the last child of the form's content.
 */
export function FormBar({
  color,
  title,
  detail,
  label,
  missing,
  pending,
  error,
  reconnect,
  icon,
  onClick,
  className = "",
}: {
  color?: string;
  title?: string;
  detail?: string;
  label: string;
  missing?: string | null;
  pending: boolean;
  error: string | null;
  reconnect?: boolean;
  icon?: React.ReactNode;
  /** Without it the button submits the form around it. */
  onClick?: () => void;
  className?: string;
}) {
  const inDrawer = !!useDrawer();
  return (
    <div
      data-drawer-bar={inDrawer || undefined}
      className={`space-y-3 ${inDrawer ? "sticky bottom-0 z-10 -mx-4 border-t border-border bg-bg px-4 pb-2 pt-3" : ""} ${className}`}
    >
      <ErrorNote error={error} reconnect={reconnect} />
      {(title || detail) && (
        <div className="flex items-start gap-2 px-1 text-sm" aria-live="polite">
          {color && <span className="mt-[5px] size-2.5 shrink-0 rounded-full" style={{ background: color }} />}
          <div className="min-w-0">
            <p className="truncate font-semibold">{title}</p>
            <p className="truncate text-muted">{detail}</p>
          </div>
        </div>
      )}
      {missing ? (
        <button type="button" disabled className="btn w-full border border-dashed border-border bg-surface-2 py-3.5 text-base text-muted disabled:opacity-100">
          {missing}
        </button>
      ) : (
        <button type={onClick ? "button" : "submit"} onClick={onClick} className="btn-primary w-full py-3.5 text-base" disabled={pending}>
          {pending ? <Spinner /> : icon} {label}
        </button>
      )}
    </div>
  );
}

/** Shown on a form reopened with what had been typed before it was closed. */
export function ResumedNote({ onReset }: { onReset: () => void }) {
  return (
    <p className="flex items-center justify-between gap-3 rounded-xl bg-accent-soft px-3 py-2 text-sm">
      <span>Ho tenuto quello che avevi scritto.</span>
      <button type="button" className="shrink-0 font-semibold text-accent" onClick={onReset}>
        Ricomincia
      </button>
    </p>
  );
}
