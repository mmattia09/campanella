import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";
import { kvGet } from "./db";

export const SESSION_COOKIE = "campanella_session";
const MAX_AGE = 180 * 24 * 3600; // a personal app: stay signed in for months

export type SessionUser = { email: string; name?: string };

function sign(payload: string): string {
  return createHmac("sha256", env.authSecret).update(payload).digest("base64url");
}

/**
 * HMAC-signed, expiring value for a cookie. `purpose` keeps one kind of
 * cookie (e.g. a WebAuthn challenge) from being replayed as another.
 */
export function sealValue(purpose: string, data: Record<string, unknown>, ttlSeconds: number): string {
  const payload = Buffer.from(JSON.stringify({ ...data, purpose, exp: Date.now() + ttlSeconds * 1000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function unsealValue<T>(purpose: string, value: string | undefined): T | null {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as T & { exp: number; purpose?: string };
    if (data.exp < Date.now() || data.purpose !== purpose) return null;
    return data;
  } catch {
    return null;
  }
}

export function createSessionValue(user: SessionUser): string {
  return sealValue("session", { email: user.email, name: user.name }, MAX_AGE);
}

export function readSessionValue(value: string | undefined): SessionUser | null {
  const data = unsealValue<SessionUser>("session", value);
  if (!data) return null;
  // Only the account that owns this instance.
  const owner = kvGet<string>("owner");
  if (!owner || owner.toLowerCase() !== data.email.toLowerCase()) return null;
  return { email: data.email, name: data.name };
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
  get secure() {
    return env.secureCookies;
  },
};

export async function getUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return readSessionValue(jar.get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = createHmac("sha256", "cmp").update(a).digest();
  const y = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(x, y);
}
