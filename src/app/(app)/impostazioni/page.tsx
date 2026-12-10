import Link from "next/link";
import { ChevronRight, Download } from "lucide-react";
import { ColorSettings, CopyField, DisconnectButton } from "@/components/settings";
import { ApiTokenManager } from "@/components/api-tokens";
import { PasskeyManager } from "@/components/passkeys";
import { PageHeader } from "@/components/ui";
import { getCalendar, getColors, getSchedule } from "@/lib/config";
import { env } from "@/lib/env";
import { listTokens } from "@/lib/api-tokens";
import { getOAuthRow, googleStatus } from "@/lib/google";
import { listPasskeys } from "@/lib/passkeys";
import { entryOf, exitOf } from "@/lib/schedule";
import { requireUser } from "@/lib/session";
import { WEEKDAYS_SHORT } from "@/lib/time";

export const metadata = { title: "Impostazioni" };

export default async function SettingsPage() {
  const user = await requireUser();
  const calendar = getCalendar();
  const schedule = getSchedule();
  const status = googleStatus();
  const row = getOAuthRow();
  const days = schedule
    .map((d, i) => (d.enabled ? `${WEEKDAYS_SHORT[i]} ${entryOf(d)}–${exitOf(d)}` : null))
    .filter(Boolean)
    .join(" · ");

  return (
    <div data-wide className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8 lg:gap-y-6 lg:space-y-0">
      <div className="lg:col-span-2">
        <PageHeader title="Impostazioni" />
      </div>

      <section>
        <h2 className="section-title">Scuola</h2>
        <div className="card divide-y divide-border">
          <Link href="/impostazioni/calendario" className="flex items-center gap-3 px-4 py-3 active:bg-surface-2 hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Calendario</span>
              <span className="block truncate text-[13px] text-muted">{calendar?.name ?? "Non scelto"}</span>
            </span>
            <ChevronRight className="size-5 text-muted" />
          </Link>
          <Link href="/impostazioni/orario" className="flex items-center gap-3 px-4 py-3 active:bg-surface-2 hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Orario e ore</span>
              <span className="block truncate text-[13px] text-muted">{days || "Nessun giorno di scuola"}</span>
            </span>
            <ChevronRight className="size-5 text-muted" />
          </Link>
        </div>
      </section>

      <section>
        <h2 className="section-title">Colori su Google Calendar</h2>
        <div className="card p-4">
          <ColorSettings initial={getColors()} />
        </div>
      </section>

      <section id="api">
        <h2 className="section-title">Token API</h2>
        <div className="card space-y-4 p-4 text-sm">
          <p className="text-muted">
            Per il Comando Rapido e gli script. Ogni token può fare solo quello che gli permetti; revocalo quando non serve più.
          </p>
          <ApiTokenManager tokens={listTokens()} />
          <div className="space-y-2 border-t border-border pt-3">
            <p>Comando Rapido: richiesta POST a</p>
            <CopyField value={`${env.baseUrl}/api/inbox`} />
            <p className="text-xs text-muted">
              Intestazione <code>Authorization: Bearer &lt;token&gt;</code>, corpo JSON con <code>title</code> e, se vuoi, <code>subject</code>,{" "}
              <code>due</code> (AAAA-MM-GG), <code>notes</code>, <code>hours</code>. La risposta contiene <code>url</code>: aprilo per organizzare il
              compito. I passi completi sono nel README.
            </p>
          </div>
        </div>
      </section>

      <section id="passkey">
        <h2 className="section-title">Passkey</h2>
        <div className="card p-4">
          <PasskeyManager
            passkeys={listPasskeys().map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt, backedUp: p.backedUp }))}
          />
        </div>
      </section>

      <section id="backup">
        <h2 className="section-title">Backup</h2>
        <div className="card space-y-3 p-4 text-sm">
          <p className="text-muted">
            Scarica il database di Campanella: collegamento a Google, passkey, impostazioni e inbox. Verifiche, eventi e compiti sono già al sicuro su
            Google Calendar. Il file contiene l&apos;accesso al tuo calendario: tienilo in un posto privato.
          </p>
          <a href="/api/backup" download className="btn-secondary w-full">
            <Download className="size-4" /> Scarica backup
          </a>
          <p className="text-xs text-muted">
            Per un backup automatico crea un <a href="#api" className="underline">token</a> con il permesso «Scaricare i backup» e chiama{" "}
            <code>GET {env.baseUrl}/api/backup</code> con <code>Authorization: Bearer &lt;token&gt;</code>, per esempio ogni notte da cron.
          </p>
        </div>
      </section>

      <section>
        <h2 className="section-title">Account</h2>
        <div className="card space-y-3 p-4 text-sm">
          <p>
            Accesso come <strong>{user.email}</strong>
          </p>
          <p className="text-muted">
            Google: {status === "ok" ? "collegato" : status === "invalid" ? "collegamento scaduto" : "non collegato"}
            {row?.updated_at ? ` · ultimo aggiornamento token ${new Date(row.updated_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}` : ""}
          </p>
          <a href="/api/auth/login" className="btn-secondary w-full">
            {status === "ok" ? "Ricollega Google" : "Collega Google"}
          </a>
          {status !== "missing" && <DisconnectButton />}
          <form action="/api/auth/logout" method="post">
            <button className="btn-ghost w-full">Esci</button>
          </form>
        </div>
      </section>
    </div>
  );
}
