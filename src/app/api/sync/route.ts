import { NextResponse, type NextRequest } from "next/server";
import { eventsVersion, syncEvents } from "@/lib/events";
import { getUser } from "@/lib/session";
import { batchStatus } from "@/lib/writes";

export const dynamic = "force-dynamic";

/**
 * Background check (`CalendarSync`), after each navigation and while saves
 * are on their way to Google:
 * - brings the events up to date with Google (at most every few seconds) and
 *   says whether they differ from the version the browser's pages were built
 *   from (`?seen=`);
 * - says which of the browser's save batches (`?batches=a,b`) are still on
 *   their way and which failed, with why.
 *
 * A route rather than a server action: the browser runs server actions one
 * at a time, so a check waiting on Google would hold up the user's own
 * actions (ticking a task off) behind it.
 */
export async function GET(req: NextRequest) {
  if (!(await getUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = req.nextUrl.searchParams;
  const seen = Number(params.get("seen"));
  const batches = (params.get("batches") ?? "").split(",").filter((b) => /^[a-z0-9]+\.\d+$/.test(b)).slice(0, 50);
  try {
    await syncEvents();
  } catch {
    // Google unreachable or disconnected: the pages say so when they load.
  }
  const version = eventsVersion();
  return NextResponse.json({ version, changed: version !== seen, ...batchStatus(batches) }, { headers: { "Cache-Control": "no-store" } });
}
