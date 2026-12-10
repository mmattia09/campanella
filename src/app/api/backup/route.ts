import { NextResponse, type NextRequest } from "next/server";
import { backupBytes } from "@/lib/db";
import { env } from "@/lib/env";
import { getUser, safeEqual } from "@/lib/session";
import { todayRome } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * Download the SQLite database: Google tokens, passkeys, settings and inbox.
 * The signed-in owner, or a script with `Authorization: Bearer <BACKUP_TOKEN>`
 * (never API_TOKEN, which a Shortcut on the phone carries).
 */
export async function GET(req: NextRequest) {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const byToken = !!env.backupToken && !!bearer && safeEqual(bearer, env.backupToken);
  if (!byToken && !(await getUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const bytes = backupBytes();
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.sqlite3",
        "Content-Disposition": `attachment; filename="campanella-${todayRome()}.db"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[campanella] backup", e);
    return NextResponse.json({ error: "backup_failed" }, { status: 500 });
  }
}
