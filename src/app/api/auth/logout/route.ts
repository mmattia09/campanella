import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { SESSION_COOKIE } from "@/lib/session";

export async function POST(req: NextRequest) {
  // Only the app's own "Esci" form: another site can't sign the owner out.
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(env.baseUrl).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const res = NextResponse.redirect(new URL("/login", env.baseUrl), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
