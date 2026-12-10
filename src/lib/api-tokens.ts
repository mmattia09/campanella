import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { parseScopes, type ApiScope } from "./api-scopes";
import { db, kvGet, kvSet } from "./db";

/**
 * Bearer tokens for /api/*, created in Impostazioni with the scopes they need.
 * Only a SHA-256 of each token is stored: the token itself is shown once, when
 * it is created. Tokens are 256-bit random, so a plain hash is enough.
 */

export type ApiToken = { id: string; name: string; scopes: ApiScope[]; hint: string; createdAt: string; lastUsedAt: string | null };

type Row = { id: string; name: string; scopes: string; hint: string; created_at: string; last_used_at: string | null };

const PREFIX = "cmp_";
export const MAX_TOKENS = 20;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

function toToken(r: Row): ApiToken {
  let scopes: ApiScope[] = [];
  try {
    scopes = parseScopes(JSON.parse(r.scopes));
  } catch {}
  return { id: r.id, name: r.name, scopes, hint: r.hint, createdAt: r.created_at, lastUsedAt: r.last_used_at };
}

function insert(name: string, scopes: ApiScope[], token: string): ApiToken {
  const row: Row = { id: randomUUID(), name, scopes: JSON.stringify(scopes), hint: token.slice(-4), created_at: new Date().toISOString(), last_used_at: null };
  db()
    .prepare("INSERT INTO api_tokens (id, name, scopes, hash, hint, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(row.id, row.name, row.scopes, hashOf(token), row.hint, row.created_at);
  return toToken(row);
}

/**
 * API_TOKEN / BACKUP_TOKEN from older setups become tokens once, with the same
 * value and scopes, so a Shortcut keeps working after the upgrade. Revoking one
 * sticks even if the variable is still set.
 */
let imported = false;
function importEnvTokens() {
  if (imported) return;
  imported = true;
  const legacy: [string | undefined, string, ApiScope[]][] = [
    [process.env.API_TOKEN, "API_TOKEN (variabile d'ambiente)", ["inbox:write", "inbox:read"]],
    [process.env.BACKUP_TOKEN, "BACKUP_TOKEN (variabile d'ambiente)", ["backup"]],
  ];
  const done = kvGet<string[]>("envTokensImported") ?? [];
  for (const [value, name, scopes] of legacy) {
    const token = value?.trim();
    if (!token) continue;
    const hash = hashOf(token);
    if (done.includes(hash)) continue;
    const exists = db().prepare("SELECT 1 FROM api_tokens WHERE hash = ?").get(hash);
    if (!exists) insert(name, scopes, token);
    done.push(hash);
  }
  kvSet("envTokensImported", done);
}

export function listTokens(): ApiToken[] {
  importEnvTokens();
  return (db().prepare("SELECT id, name, scopes, hint, created_at, last_used_at FROM api_tokens ORDER BY created_at").all() as Row[]).map(toToken);
}

/** A new token: the returned `token` is the only time it can be seen. */
export function createToken(name: string, scopes: ApiScope[]): { token: string; info: ApiToken } {
  const token = PREFIX + randomBytes(32).toString("base64url");
  return { token, info: insert(name, scopes, token) };
}

export function deleteToken(id: string) {
  db().prepare("DELETE FROM api_tokens WHERE id = ?").run(id);
}

/**
 * The bearer token of a request, checked against a scope: "ok", "invalid"
 * (missing or unknown) or "forbidden" (valid, but without that scope).
 */
export function checkBearer(authorization: string | null, scope: ApiScope): "ok" | "invalid" | "forbidden" {
  importEnvTokens();
  const given = (authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!given) return "invalid";
  const row = db().prepare("SELECT id, scopes FROM api_tokens WHERE hash = ?").get(hashOf(given)) as { id: string; scopes: string } | undefined;
  if (!row) return "invalid";
  db().prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
  let scopes: ApiScope[] = [];
  try {
    scopes = parseScopes(JSON.parse(row.scopes));
  } catch {}
  return scopes.includes(scope) ? "ok" : "forbidden";
}
