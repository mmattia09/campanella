import "server-only";
import { auth, calendar, type calendar_v3 } from "@googleapis/calendar";
import { db } from "./db";
import { env } from "./env";
import { BrokenMetaError } from "./meta";

export const SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

/** Google access was revoked or the refresh token expired: sign in again. */
export class ReconnectError extends Error {
  constructor(message = "Il collegamento con Google è scaduto: ricollega l'account.") {
    super(message);
    this.name = "ReconnectError";
  }
}

/** The app isn't configured yet (no school calendar chosen). */
export class SetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetupError";
  }
}

/** Google answered with an error or didn't answer at all. */
export class GoogleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleError";
  }
}

/** The event (or calendar) doesn't exist, or was deleted. */
export class NotFoundError extends GoogleError {
  constructor(message = "Evento o calendario non trovato su Google Calendar.") {
    super(message);
    this.name = "NotFoundError";
  }
}

type OAuthRow = {
  email: string;
  name: string | null;
  refresh_token: string | null;
  access_token: string | null;
  expiry: number | null;
  invalid: number;
  updated_at: string;
};

export function oauthClient() {
  return new auth.OAuth2({
    clientId: env.googleClientId,
    clientSecret: env.googleClientSecret,
    redirectUri: `${env.baseUrl}/api/auth/callback`,
  });
}

export function getOAuthRow(): OAuthRow | null {
  return (db().prepare("SELECT * FROM oauth WHERE id = 1").get() as OAuthRow | undefined) ?? null;
}

export function saveTokens(t: {
  email: string;
  name?: string | null;
  refresh_token?: string | null;
  access_token?: string | null;
  expiry_date?: number | null;
}) {
  const prev = getOAuthRow();
  // Google only sends a refresh token on consent: never drop the one we have.
  const refresh = t.refresh_token ?? (prev?.email === t.email ? prev.refresh_token : null);
  db()
    .prepare(
      `INSERT INTO oauth (id, email, name, refresh_token, access_token, expiry, invalid, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name,
         refresh_token = excluded.refresh_token, access_token = excluded.access_token,
         expiry = excluded.expiry, invalid = 0, updated_at = excluded.updated_at`,
    )
    .run(t.email, t.name ?? prev?.name ?? null, refresh, t.access_token ?? null, t.expiry_date ?? null, new Date().toISOString());
}

export function markInvalid() {
  db().prepare("UPDATE oauth SET invalid = 1, access_token = NULL WHERE id = 1").run();
}

export function deleteTokens() {
  db().prepare("DELETE FROM oauth").run();
}

export function googleStatus(): "ok" | "missing" | "invalid" {
  const row = getOAuthRow();
  if (!row || !row.refresh_token) return "missing";
  return row.invalid ? "invalid" : "ok";
}

function authedClient() {
  const row = getOAuthRow();
  if (!row || !row.refresh_token || row.invalid) throw new ReconnectError();
  const client = oauthClient();
  client.setCredentials({
    refresh_token: row.refresh_token,
    access_token: row.access_token ?? undefined,
    expiry_date: row.expiry ?? undefined,
  });
  // Refreshed access tokens are persisted, so a restart doesn't refresh again.
  client.on("tokens", (tokens) => {
    db()
      .prepare("UPDATE oauth SET access_token = ?, expiry = ?, refresh_token = COALESCE(?, refresh_token), updated_at = ? WHERE id = 1")
      .run(tokens.access_token ?? null, tokens.expiry_date ?? null, tokens.refresh_token ?? null, new Date().toISOString());
  });
  return client;
}

export function calendarApi(): calendar_v3.Calendar {
  // GOOGLE_API_ROOT points the client at a fake Calendar API (scripts/fake-calendar.mjs): development only.
  return calendar({ version: "v3", auth: authedClient(), timeout: 15000, retry: true, rootUrl: process.env.GOOGLE_API_ROOT || undefined });
}

type GaxiosLike = {
  code?: string | number;
  status?: number;
  response?: { status?: number; data?: { error?: string | { message?: string }; error_description?: string } };
  message?: string;
};

/** Run a Calendar call, turning Google's failures into the app's two errors. */
export async function withGoogle<T>(fn: (api: calendar_v3.Calendar) => Promise<T>): Promise<T> {
  const api = calendarApi();
  try {
    return await fn(api);
  } catch (e) {
    // The app's own errors (thrown inside `fn`) already carry the right message.
    if (e instanceof GoogleError || e instanceof ReconnectError || e instanceof SetupError || e instanceof BrokenMetaError) throw e;
    const err = e as GaxiosLike;
    const status = err.response?.status ?? err.status ?? (typeof err.code === "number" ? err.code : undefined);
    const data = err.response?.data;
    const code = typeof data?.error === "string" ? data.error : undefined;
    if (code === "invalid_grant" || code === "unauthorized_client" || status === 401) {
      markInvalid();
      throw new ReconnectError();
    }
    if (status === 403 && /insufficient/i.test(err.message ?? "")) {
      markInvalid();
      throw new ReconnectError("Mancano i permessi sul calendario: ricollega l'account e accetta tutte le autorizzazioni.");
    }
    if (status === 404 || status === 410) throw new NotFoundError();
    if (status === 403 || status === 429) throw new GoogleError("Google Calendar sta limitando le richieste: riprova tra poco.");
    if (status && status >= 500) throw new GoogleError("Google Calendar non risponde in questo momento: riprova tra poco.");
    if (!status) throw new GoogleError("Impossibile raggiungere Google Calendar: controlla la connessione e riprova.");
    const msg = typeof data?.error === "object" ? data.error.message : err.message;
    throw new GoogleError(`Errore da Google Calendar: ${msg ?? "sconosciuto"}`);
  }
}
