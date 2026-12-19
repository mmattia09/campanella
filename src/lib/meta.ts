/**
 * Campanella's data inside a Google Calendar event description.
 *
 * The description keeps whatever the user wrote; the app's own data lives in
 * one delimited block appended after it:
 *
 *   Ripassare il capitolo 4
 *
 *   --- campanella ---
 *   {"v":1,"kind":"verifica","subject":"Storia"}
 *   --- /campanella ---
 *
 * Parsing tolerates the HTML Google Calendar's web editor produces when the
 * description is edited there (`<br>`, `&quot;`, wrapping tags). Writing only
 * ever replaces the block: the free text around it is preserved verbatim.
 */
import { z } from "zod";

export const BLOCK_START = "--- campanella ---";
export const BLOCK_END = "--- /campanella ---";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OutcomeSchema = z.object({
  // "ignorato": the user chose not to answer; the question is not asked again.
  status: z.enum(["si", "no", "spostato", "ignorato"]),
  at: z.string(),
});

export const MoveSchema = z.object({
  from: z.string(), // previous start (RFC 3339 or YYYY-MM-DD)
  to: z.string(),
  at: z.string(),
});

export const TaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subject: z.string().optional(),
  due: dateStr.optional(),
  hours: z.number().min(0).max(100),
  notes: z.string().optional(),
  done: z.boolean().optional(),
});

export const AllocationSchema = z.object({
  taskId: z.string().min(1),
  hours: z.number().min(0).max(24),
  done: z.boolean().optional(),
  // Title and subject copied for display, so a session reads well on its own.
  title: z.string().optional(),
});

export const MetaSchema = z.object({
  v: z.literal(1).default(1),
  // "lezione": the second half of a lesson occurrence split around a substitution.
  kind: z.enum(["verifica", "evento", "supplenza", "sessione", "compito", "lezione"]).optional(),
  // An oral test ("interrogazione"): a "verifica" in everything but its name.
  oral: z.boolean().optional(),
  subject: z.string().optional(),
  periods: z.array(z.number().int().min(1).max(15)).optional(),
  outcome: OutcomeSchema.optional(),
  moves: z.array(MoveSchema).optional(),
  tasks: z.array(TaskSchema).optional(),
  allocations: z.array(AllocationSchema).optional(),
});

export type Outcome = z.infer<typeof OutcomeSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type Allocation = z.infer<typeof AllocationSchema>;
export type Meta = z.infer<typeof MetaSchema>;

export type ParsedDescription = {
  /** The user's own text, block removed, exactly as stored (may be HTML). */
  text: string;
  meta: Meta | null;
  /** A block was present but could not be read. */
  broken: boolean;
};

const ENTITIES: Record<string, string> = {
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
  "&amp;": "&",
};

function htmlToText(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(quot|#34|#39|apos|lt|gt|nbsp|amp);/g, (m) => ENTITIES[m] ?? m);
}

/** Positions of the block markers, matched in raw or HTML-escaped form. */
function locate(desc: string): { start: number; bodyStart: number; bodyEnd: number; end: number } | null {
  const startRe = /-{3}\s*campanella\s*-{3}/i;
  const endRe = /-{3}\s*\/\s*campanella\s*-{3}/i;
  const s = startRe.exec(desc);
  if (!s) return null;
  const rest = desc.slice(s.index + s[0].length);
  const e = endRe.exec(rest);
  const bodyStart = s.index + s[0].length;
  if (!e) return { start: s.index, bodyStart, bodyEnd: desc.length, end: desc.length };
  return {
    start: s.index,
    bodyStart,
    bodyEnd: bodyStart + e.index,
    end: bodyStart + e.index + e[0].length,
  };
}

function trimJoin(before: string, after: string): string {
  const b = before.replace(/(\s|<br\s*\/?>)+$/i, "");
  const a = after.replace(/^(\s|<br\s*\/?>)+/i, "");
  if (b && a) return `${b}\n${a}`;
  return b || a;
}

export function parseDescription(desc: string | null | undefined): ParsedDescription {
  const raw = desc ?? "";
  const loc = locate(raw);
  if (!loc) return { text: raw, meta: null, broken: false };
  const text = trimJoin(raw.slice(0, loc.start), raw.slice(loc.end));
  const body = htmlToText(raw.slice(loc.bodyStart, loc.bodyEnd)).trim();
  try {
    const parsed = MetaSchema.safeParse(JSON.parse(body));
    if (parsed.success) return { text, meta: parsed.data, broken: false };
  } catch {
    // fall through
  }
  return { text, meta: null, broken: true };
}

/** True when the meta carries nothing worth storing. */
function isEmpty(meta: Meta): boolean {
  return (
    !meta.kind &&
    !meta.subject &&
    !meta.periods?.length &&
    !meta.outcome &&
    !meta.moves?.length &&
    !meta.tasks?.length &&
    !meta.allocations?.length
  );
}

/** Rebuild a description: the user's text, then the block (or no block). */
export function buildDescription(text: string, meta: Meta | null): string {
  const userText = text.replace(/\s+$/, "");
  if (!meta || isEmpty(meta)) return userText;
  const clean = MetaSchema.parse({ ...meta, v: 1 });
  // An emptied list (the last task deleted) is the same as none.
  for (const k of ["periods", "moves", "tasks", "allocations"] as const) if (clean[k]?.length === 0) delete clean[k];
  const block = `${BLOCK_START}\n${JSON.stringify(clean)}\n${BLOCK_END}`;
  return userText ? `${userText}\n\n${block}` : block;
}

/**
 * Apply `fn` to the meta of a description and return the new description.
 * A broken block is never overwritten silently: the caller gets an error.
 */
export class BrokenMetaError extends Error {}

export function updateDescription(desc: string | null | undefined, fn: (meta: Meta) => Meta | null): string {
  const parsed = parseDescription(desc);
  if (parsed.broken) {
    throw new BrokenMetaError(
      "Il blocco dati di Campanella in questo evento è danneggiato: correggilo o cancellalo da Google Calendar.",
    );
  }
  const next = fn(parsed.meta ?? { v: 1 });
  return buildDescription(parsed.text, next);
}

/** Plain text of the user's part, for display. */
export function userTextPlain(text: string): string {
  return htmlToText(text).replace(/\n{3,}/g, "\n\n").trim();
}
