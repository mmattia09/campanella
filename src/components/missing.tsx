import Link from "next/link";

/** What was asked for is gone; `home` offers the way out where there is no app around it. */
export function Missing({ home = false }: { home?: boolean }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-16 text-center">
      <p className="text-5xl font-bold text-accent">404</p>
      <p className="text-muted">Qui non c&apos;è niente: forse l&apos;evento è stato cancellato da Google Calendar.</p>
      {home && (
        <Link href="/" className="btn-primary">
          Torna a oggi
        </Link>
      )}
    </div>
  );
}
