import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-5xl font-bold text-accent">404</p>
      <p className="text-muted">Qui non c&apos;è niente: forse l&apos;evento è stato cancellato da Google Calendar.</p>
      <Link href="/" className="btn-primary">
        Torna a oggi
      </Link>
    </main>
  );
}
