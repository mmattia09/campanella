import { redirect } from "next/navigation";
import { Bell } from "lucide-react";
import { PasskeyLoginButton } from "@/components/passkeys";
import { env } from "@/lib/env";
import { countPasskeys } from "@/lib/passkeys";
import { getUser } from "@/lib/session";

export const metadata = { title: "Accedi" };

const ERRORS: Record<string, string> = {
  annullato: "Accesso annullato.",
  stato: "La richiesta di accesso è scaduta: riprova.",
  google: "Google non ha completato l'accesso: riprova.",
  email: "L'account Google non ha un'email verificata.",
  permessi: "Servono i permessi sul calendario: riprova e lascia spuntate tutte le caselle.",
  account: "Questa istanza di Campanella appartiene a un altro account Google.",
  config: "Mancano le credenziali OAuth di Google.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ errore?: string }> }) {
  if (await getUser()) redirect("/");
  const { errore } = await searchParams;
  const configured = env.googleConfigured;
  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-6 px-6 text-center">
      <span className="flex size-20 items-center justify-center rounded-[22px] bg-accent text-accent-text shadow-lg">
        <Bell className="size-11" strokeWidth={2} />
      </span>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Campanella</h1>
        <p className="mt-2 text-muted">Orario, verifiche e compiti, direttamente sul tuo Google Calendar.</p>
      </div>
      {!configured && (
        <div className="card space-y-2 p-4 text-left text-sm">
          <p className="font-semibold">Manca il collegamento a Google Cloud</p>
          <p className="text-muted">
            Imposta <code>GOOGLE_CLIENT_ID</code> e <code>GOOGLE_CLIENT_SECRET</code> nel file <code>.env</code> (o <code>.env.local</code> in sviluppo) e
            riavvia. Il redirect URI da registrare su Google Cloud è:
          </p>
          <code className="block break-all rounded-lg bg-surface-2 px-2 py-1.5 text-[13px]">{env.baseUrl}/api/auth/callback</code>
          <p className="text-muted">I passaggi completi sono nel README, sezione “Google Cloud setup”.</p>
        </div>
      )}
      {errore && configured && (
        <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
          {ERRORS[errore] ?? "Accesso non riuscito."}
        </p>
      )}
      <a href="/api/auth/login" className={`btn-primary w-full py-3.5 text-base ${configured ? "" : "pointer-events-none opacity-50"}`} aria-disabled={!configured}>
        Accedi con Google
      </a>
      {countPasskeys() > 0 && <PasskeyLoginButton />}
      <p className="text-xs text-muted">
        Campanella legge l&apos;elenco dei tuoi calendari e modifica solo gli eventi del calendario della scuola che sceglierai.
      </p>
    </main>
  );
}
