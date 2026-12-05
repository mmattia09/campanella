import { NextResponse, type NextRequest } from "next/server";
import { kvGet, kvSet } from "@/lib/db";
import { getCalendar } from "@/lib/config";
import { env } from "@/lib/env";
import { oauthClient, saveTokens, SCOPES } from "@/lib/google";
import { createSessionValue, SESSION_COOKIE, sessionCookieOptions, safeEqual } from "@/lib/session";

export const dynamic = "force-dynamic";

function fail(reason: string) {
  const url = new URL("/login", env.baseUrl);
  url.searchParams.set("errore", reason);
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  if (params.get("error")) return fail("annullato");
  const code = params.get("code");
  const state = params.get("state");
  const expected = req.cookies.get("campanella_oauth_state")?.value;
  if (!code || !state || !expected || !safeEqual(state, expected)) return fail("stato");

  const client = oauthClient();
  let tokens;
  try {
    ({ tokens } = await client.getToken(code));
  } catch {
    return fail("google");
  }
  if (!tokens.id_token) return fail("google");
  let payload;
  try {
    payload = (await client.verifyIdToken({ idToken: tokens.id_token, audience: env.googleClientId })).getPayload();
  } catch {
    return fail("google");
  }
  if (!payload?.email || !payload.email_verified) return fail("email");

  const granted = (tokens.scope ?? "").split(" ");
  if (!SCOPES.filter((s) => s.startsWith("https://")).every((s) => granted.includes(s))) return fail("permessi");

  // The first account to sign in owns this instance; nobody else gets in.
  const owner = kvGet<string>("owner");
  if (owner && owner.toLowerCase() !== payload.email.toLowerCase()) return fail("account");
  if (!owner) kvSet("owner", payload.email);

  saveTokens({
    email: payload.email,
    name: payload.name ?? null,
    refresh_token: tokens.refresh_token ?? null,
    access_token: tokens.access_token ?? null,
    expiry_date: tokens.expiry_date ?? null,
  });

  const res = NextResponse.redirect(new URL(getCalendar() ? "/" : "/impostazioni/calendario", env.baseUrl));
  res.cookies.set(SESSION_COOKIE, createSessionValue({ email: payload.email, name: payload.name }), {
    ...sessionCookieOptions,
    secure: env.secureCookies,
  });
  res.cookies.delete({ name: "campanella_oauth_state", path: "/api/auth" });
  return res;
}
