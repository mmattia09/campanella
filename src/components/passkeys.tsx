"use client";

import { useState, useSyncExternalStore } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { Fingerprint, KeyRound, Plus, Trash2 } from "lucide-react";
import { passkeyLogin, passkeyLoginOptions, passkeyRegister, passkeyRegistrationOptions, removePasskey } from "@/app/passkey-actions";
import { ErrorNote, Spinner } from "./ui";

/** The browser's own errors, in Italian; cancelling is not an error. */
function browserMessage(e: unknown): string | null {
  const cause = e instanceof WebAuthnError && e.cause instanceof Error ? e.cause.name : "";
  const name = e instanceof WebAuthnError ? e.code : e instanceof Error ? e.name : "";
  if (cause === "NotAllowedError" || cause === "AbortError") return null;
  if (name === "NotAllowedError" || name === "ERROR_CEREMONY_ABORTED" || name === "AbortError") return null;
  if (name === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || name === "InvalidStateError") return "Questo dispositivo ha già una passkey per Campanella.";
  if (name === "SecurityError" || name === "ERROR_INVALID_DOMAIN") return "Le passkey funzionano solo su HTTPS (o localhost) e all'indirizzo di BASE_URL.";
  return e instanceof Error ? e.message : "Operazione non riuscita.";
}

const noSubscribe = () => () => {};

/** null while server-rendering, then whether the browser has WebAuthn. */
function useSupported(): boolean | null {
  return useSyncExternalStore(noSubscribe, browserSupportsWebAuthn, () => null);
}

export function PasskeyLoginButton() {
  const supported = useSupported();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (supported === false) return null;

  async function login() {
    setError(null);
    setPending(true);
    try {
      const opts = await passkeyLoginOptions();
      if (!opts.ok) return setError(opts.message);
      const response = await startAuthentication({ optionsJSON: opts.data });
      const r = await passkeyLogin(response);
      if (!r.ok) return setError(r.message);
      window.location.replace("/");
    } catch (e) {
      setError(browserMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="w-full space-y-2">
      <button className="btn-secondary w-full py-3.5 text-base" disabled={pending || supported === null} onClick={login}>
        {pending ? <Spinner /> : <Fingerprint className="size-5" />} Accedi con passkey
      </button>
      <ErrorNote error={error} />
    </div>
  );
}

type PasskeyInfo = { id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean };

const fmt = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", year: "numeric" });

export function PasskeyManager({ passkeys }: { passkeys: PasskeyInfo[] }) {
  const supported = useSupported();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setError(null);
    setPending("add");
    try {
      const opts = await passkeyRegistrationOptions();
      if (!opts.ok) return setError(opts.message);
      const response = await startRegistration({ optionsJSON: opts.data });
      const r = await passkeyRegister(response);
      if (!r.ok) setError(r.message);
    } catch (e) {
      setError(browserMessage(e));
    } finally {
      setPending(null);
    }
  }

  async function remove(p: PasskeyInfo) {
    if (!confirm(`Rimuovere la passkey "${p.name}"? Ricordati di cancellarla anche dal portachiavi del dispositivo.`)) return;
    setPending(p.id);
    const r = await removePasskey(p.id).catch(() => ({ ok: false as const, message: "Connessione persa." }));
    if (!r.ok) setError(r.message);
    setPending(null);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Entra con Face ID, Touch ID o una chiave di sicurezza, senza passare da Google. Il collegamento al calendario resta quello fatto con Google.
      </p>
      {passkeys.length > 0 && (
        <div className="divide-y divide-border rounded-xl border border-border">
          {passkeys.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <KeyRound className="size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className="block text-xs text-muted">
                  aggiunta {fmt(p.createdAt)}
                  {p.lastUsedAt ? ` · usata ${fmt(p.lastUsedAt)}` : ""}
                  {p.backedUp ? " · sincronizzata" : ""}
                </span>
              </span>
              <button aria-label={`Rimuovi ${p.name}`} className="rounded-full p-2 text-muted active:bg-surface-2 hover:bg-surface-2" disabled={!!pending} onClick={() => remove(p)}>
                {pending === p.id ? <Spinner /> : <Trash2 className="size-4" />}
              </button>
            </div>
          ))}
        </div>
      )}
      {supported === false ? (
        <p className="text-sm text-muted">Questo browser non supporta le passkey.</p>
      ) : (
        <button className="btn-secondary w-full" disabled={!!pending || supported === null} onClick={add}>
          {pending === "add" ? <Spinner /> : <Plus className="size-4" />} Aggiungi una passkey
        </button>
      )}
      <ErrorNote error={error} />
    </div>
  );
}
