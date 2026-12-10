"use client";

import { useState } from "react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { createApiToken, revokeApiToken } from "@/app/token-actions";
import { API_SCOPES, SCOPE_INFO, type ApiScope } from "@/lib/api-scopes";
import { CopyField } from "./settings";
import { ErrorNote, Spinner } from "./ui";

type TokenInfo = { id: string; name: string; scopes: ApiScope[]; hint: string; createdAt: string; lastUsedAt: string | null };

const fmt = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", year: "numeric" });
const lost = { ok: false as const, message: "Connessione persa: controlla la rete e riprova." };

/** Tokens for the Shortcut and scripts: create one with the scopes it needs, see it once, revoke it. */
export function ApiTokenManager({ tokens }: { tokens: TokenInfo[] }) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["inbox:write"]);
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggle(s: ApiScope) {
    setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : API_SCOPES.filter((x) => x === s || cur.includes(x))));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending("create");
    const r = await createApiToken({ name, scopes }).catch(() => lost);
    setPending(null);
    if (!r.ok) return setError(r.message);
    setCreated({ name: name.trim(), token: r.data.token });
    setCreating(false);
    setName("");
    setScopes(["inbox:write"]);
  }

  async function revoke(t: TokenInfo) {
    if (!confirm(`Revocare "${t.name}"? Chi lo usa (Comando Rapido, script) smetterà di funzionare.`)) return;
    setError(null);
    setPending(t.id);
    const r = await revokeApiToken(t.id).catch(() => lost);
    setPending(null);
    if (!r.ok) setError(r.message);
  }

  return (
    <div className="space-y-3">
      {created && (
        <div className="space-y-2 rounded-xl bg-accent-soft p-3 text-sm">
          <p className="font-semibold">Token &quot;{created.name}&quot; creato</p>
          <p className="text-muted">Copialo adesso: per sicurezza non verrà più mostrato.</p>
          <CopyField value={created.token} />
          <button type="button" className="btn-ghost w-full" onClick={() => setCreated(null)}>
            Fatto, l&apos;ho copiato
          </button>
        </div>
      )}

      {tokens.length > 0 ? (
        <div className="divide-y divide-border rounded-xl border border-border">
          {tokens.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <KeyRound className="size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.name}</span>
                <span className="mt-0.5 flex flex-wrap gap-1">
                  {t.scopes.map((s) => (
                    <span key={s} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium">
                      {SCOPE_INFO[s].label}
                    </span>
                  ))}
                </span>
                <span className="mt-0.5 block text-xs text-muted">
                  …{t.hint} · creato {fmt(t.createdAt)} · {t.lastUsedAt ? `usato ${fmt(t.lastUsedAt)}` : "mai usato"}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Revoca ${t.name}`}
                className="rounded-full p-2 text-muted hover:bg-surface-2 active:bg-surface-2"
                disabled={!!pending}
                onClick={() => revoke(t)}
              >
                {pending === t.id ? <Spinner /> : <Trash2 className="size-4" />}
              </button>
            </div>
          ))}
        </div>
      ) : (
        !creating && <p className="text-sm text-muted">Nessun token: l&apos;API è spenta.</p>
      )}

      {creating ? (
        <form onSubmit={create} className="space-y-3 rounded-xl border border-border p-3">
          <label className="block">
            <span className="label">Nome</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Comando Rapido iPhone" maxLength={60} autoFocus />
          </label>
          <fieldset className="space-y-1">
            <legend className="label">Permessi</legend>
            {API_SCOPES.map((s) => (
              <label key={s} className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-1.5 hover:bg-surface-2">
                <input type="checkbox" className="mt-1 size-4 accent-accent" checked={scopes.includes(s)} onChange={() => toggle(s)} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{SCOPE_INFO[s].label}</span>
                  <span className="block text-xs text-muted">{SCOPE_INFO[s].hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={() => (setCreating(false), setError(null))}>
              Annulla
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={!!pending || !name.trim() || scopes.length === 0}>
              {pending === "create" && <Spinner />} Crea token
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-secondary w-full" disabled={!!pending} onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Nuovo token
        </button>
      )}
      <ErrorNote error={error} />
    </div>
  );
}
