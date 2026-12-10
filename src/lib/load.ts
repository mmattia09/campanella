import "server-only";
import { z } from "zod";
import { GoogleError, NotFoundError, ReconnectError, SetupError } from "./google";
import { BrokenMetaError } from "./meta";

/** `notFound`: the event is gone from Google Calendar (pages answer 404). */
export type Failure = { ok: false; kind: "reconnect" | "google" | "setup" | "error"; message: string; notFound?: boolean };
export type LoadResult<T> = { ok: true; data: T } | Failure;

// Zod's own messages, for the limits that have no message of their own, in Italian.
z.config(z.locales.it());

export function toFailure(e: unknown): Failure {
  // Invalid input: the first problem, not the JSON dump that is ZodError's message.
  if (e instanceof z.ZodError) return { ok: false, kind: "error", message: e.issues[0]?.message ?? "Dati non validi." };
  if (e instanceof ReconnectError) return { ok: false, kind: "reconnect", message: e.message };
  if (e instanceof SetupError) return { ok: false, kind: "setup", message: e.message };
  if (e instanceof NotFoundError) return { ok: false, kind: "google", message: e.message, notFound: true };
  if (e instanceof GoogleError || e instanceof BrokenMetaError) return { ok: false, kind: "google", message: e.message };
  // Re-throw Next's control-flow errors (redirect, notFound).
  if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
  console.error("[campanella]", e);
  return { ok: false, kind: "error", message: e instanceof Error ? e.message : "Errore inatteso." };
}

/** Run a loader and turn Google failures into a value pages can render. */
export async function load<T>(fn: () => Promise<T>): Promise<LoadResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return toFailure(e);
  }
}
