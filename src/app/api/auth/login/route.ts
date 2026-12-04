import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { oauthClient, SCOPES } from "@/lib/google";
import { randomToken } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!env.googleConfigured) return NextResponse.redirect(new URL("/login?errore=config", env.baseUrl));
  const state = randomToken(16);
  const url = oauthClient().generateAuthUrl({
    access_type: "offline",
    // Always ask for consent so Google hands out a fresh refresh token.
    prompt: "consent",
    include_granted_scopes: true,
    scope: SCOPES,
    state,
  });
  const res = NextResponse.redirect(url);
  res.cookies.set("campanella_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.secureCookies,
    path: "/api/auth",
    maxAge: 600,
  });
  return res;
}
