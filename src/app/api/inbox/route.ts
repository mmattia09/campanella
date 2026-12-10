import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { ApiScope } from "@/lib/api-scopes";
import { checkBearer } from "@/lib/api-tokens";
import { addInboxItem, listInbox, organizeUrl } from "@/lib/inbox";
import { isDateStr } from "@/lib/time";

export const dynamic = "force-dynamic";

/** A token from Impostazioni → Token API, with the scope the method needs. */
function authorized(req: NextRequest, scope: ApiScope): NextResponse | null {
  const check = checkBearer(req.headers.get("authorization"), scope);
  if (check === "invalid") return NextResponse.json({ error: "unauthorized", message: "Token mancante o revocato: creane uno in Impostazioni → Token API." }, { status: 401 });
  if (check === "forbidden") return NextResponse.json({ error: "forbidden", message: `Il token non ha il permesso ${scope}.` }, { status: 403 });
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
  const denied = authorized(req, "inbox:write");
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
  const denied = authorized(req, "inbox:read");
  if (denied) return denied;
  return NextResponse.json({
    items: listInbox().map((i) => ({ id: i.id, title: i.title, subject: i.subject, due: i.due, hours: i.hours, url: organizeUrl(i), createdAt: i.created_at })),
  });
}
