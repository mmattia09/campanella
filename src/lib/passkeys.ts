import "server-only";
import { randomBytes } from "node:crypto";
import { db, kvGet, kvSet } from "./db";
import { env } from "./env";

export type Passkey = {
  id: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: string[];
  name: string;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

type Row = {
  id: string;
  public_key: Uint8Array;
  counter: number;
  transports: string | null;
  name: string;
  device_type: string | null;
  backed_up: number;
  created_at: string;
  last_used_at: string | null;
};

function fromRow(r: Row): Passkey {
  return {
    id: r.id,
    publicKey: new Uint8Array(r.public_key),
    counter: r.counter,
    transports: r.transports ? (JSON.parse(r.transports) as string[]) : [],
    name: r.name,
    deviceType: r.device_type,
    backedUp: !!r.backed_up,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
  };
}

/** Relying party: passkeys are bound to the hostname of BASE_URL. */
export function relyingParty() {
  const url = new URL(env.baseUrl);
  return { rpID: url.hostname, origin: url.origin, rpName: "Campanella" };
}

/** Stable, opaque WebAuthn user handle for the owner (never the email). */
export function webauthnUserId(): Uint8Array<ArrayBuffer> {
  let id = kvGet<string>("webauthn_user_id");
  if (!id) {
    id = randomBytes(32).toString("base64url");
    kvSet("webauthn_user_id", id);
  }
  return new Uint8Array(Buffer.from(id, "base64url"));
}

export function listPasskeys(): Passkey[] {
  return (db().prepare("SELECT * FROM passkeys ORDER BY created_at").all() as Row[]).map(fromRow);
}

export function countPasskeys(): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM passkeys").get() as { n: number }).n;
}

export function getPasskey(id: string): Passkey | null {
  const r = db().prepare("SELECT * FROM passkeys WHERE id = ?").get(id) as Row | undefined;
  return r ? fromRow(r) : null;
}

export function savePasskey(p: Omit<Passkey, "createdAt" | "lastUsedAt">) {
  db()
    .prepare(
      "INSERT INTO passkeys (id, public_key, counter, transports, name, device_type, backed_up, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(p.id, p.publicKey, p.counter, JSON.stringify(p.transports), p.name, p.deviceType, p.backedUp ? 1 : 0, new Date().toISOString());
}

export function touchPasskey(id: string, counter: number) {
  db().prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").run(counter, new Date().toISOString(), id);
}

export function deletePasskey(id: string) {
  db().prepare("DELETE FROM passkeys WHERE id = ?").run(id);
}

/** A readable default name from the browser's user agent. */
export function guessDeviceName(ua: string | null): string {
  const s = ua ?? "";
  const device = /iPhone/.test(s)
    ? "iPhone"
    : /iPad/.test(s)
      ? "iPad"
      : /Android/.test(s)
        ? "Android"
        : /Macintosh|Mac OS X/.test(s)
          ? "Mac"
          : /Windows/.test(s)
            ? "Windows"
            : /Linux/.test(s)
              ? "Linux"
              : "Dispositivo";
  const date = new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", year: "numeric" });
  return `${device} · ${date}`;
}
