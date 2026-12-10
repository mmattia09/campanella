import { NextResponse, type NextRequest } from "next/server";
import { backupBytes } from "@/lib/db";
import { checkBearer } from "@/lib/api-tokens";
import { getUser } from "@/lib/session";
import { todayRome } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * Download the SQLite database: Google tokens, passkeys, settings and inbox.
 * The signed-in owner, or a script whose token has the `backup` scope.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (auth) {
    const check = checkBearer(auth, "backup");
    if (check === "invalid") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (check === "forbidden") return NextResponse.json({ error: "forbidden", message: "Il token non ha il permesso backup." }, { status: 403 });
  } else if (!(await getUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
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
