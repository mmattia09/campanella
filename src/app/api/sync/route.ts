import { NextResponse, type NextRequest } from "next/server";
import { eventsVersion, syncEvents } from "@/lib/events";
import { getUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Background check after a navigation (`CalendarSync`): bring the events up
 * to date with Google (at most every few seconds) and say whether they differ
 * from the version the browser's pages were built from (`?seen=`).
 *
 * A route rather than a server action: the browser runs server actions one
 * at a time, so a check waiting on Google would hold up the user's own
 * actions (ticking a task off) behind it.
 */
export async function GET(req: NextRequest) {
  if (!(await getUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const seen = Number(req.nextUrl.searchParams.get("seen"));
  try {
    await syncEvents();
  } catch {
    // Google unreachable or disconnected: the pages say so when they load.
  }
  const version = eventsVersion();
  return NextResponse.json({ version, changed: version !== seen }, { headers: { "Cache-Control": "no-store" } });
}
