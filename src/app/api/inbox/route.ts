import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { addInboxItem, listInbox, organizeUrl } from "@/lib/inbox";
import { safeEqual } from "@/lib/session";
import { isDateStr } from "@/lib/time";

export const dynamic = "force-dynamic";

function authorized(req: NextRequest): NextResponse | null {
  const token = env.apiToken;
  if (!token) return NextResponse.json({ error: "api_disabled", message: "Imposta API_TOKEN per usare l'API." }, { status: 503 });
  const header = req.headers.get("authorization") ?? "";
  const given = header.replace(/^Bearer\s+/i, "").trim();
  if (!given || !safeEqual(given, token)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return null;
}

/** Shortcuts sends empty fields as "", and numbers sometimes as "1,5". */
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const Body = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  due: z.preprocess(emptyToUndefined, z.string().refine(isDateStr, "due deve essere YYYY-MM-DD").optional()),
  notes: z.preprocess(emptyToUndefined, z.string().max(4000).optional()),
  hours: z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replace(",", "."))) : v),
    z.number().min(0).max(100).optional(),
  ),
});

export async function POST(req: NextRequest) {
  const denied = authorized(req);
  if (denied) return denied;
  let raw: unknown;
  const type = req.headers.get("content-type") ?? "";
  try {
    raw = type.includes("application/json") ? await req.json() : Object.fromEntries((await req.formData()).entries());
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Corpo della richiesta non leggibile." }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  const item = addInboxItem(parsed.data);
  return NextResponse.json(
    {
      id: item.id,
      url: organizeUrl(item),
      item: { title: item.title, subject: item.subject, due: item.due, notes: item.notes, hours: item.hours, createdAt: item.created_at },
    },
    { status: 201 },
  );
}

export async function GET(req: NextRequest) {
  const denied = authorized(req);
  if (denied) return denied;
  return NextResponse.json({
    items: listInbox().map((i) => ({ id: i.id, title: i.title, subject: i.subject, due: i.due, hours: i.hours, url: organizeUrl(i), createdAt: i.created_at })),
  });
}
