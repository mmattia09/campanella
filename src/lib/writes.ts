import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { toFailure } from "./load";

/*
 * Write-behind for Google Calendar.
 *
 * An action changes the in-memory snapshot at once (events.ts) and queues the
 * Google request here, so the browser never waits on Google to save. Each
 * action's writes form a batch; the browser follows its batches through
 * `/api/sync` and hears of a failure there. Writes run one at a time, in the
 * order they were made, so a later change never overtakes an earlier one.
 *
 * Queued writes live in this process: a restart in the second or so a write
 * waits would lose it (the next sync then shows the calendar as Google has it).
 */

type Context = { batch: string | null; inline: boolean };

type Failed = { message: string; reconnect: boolean; at: number };

type State = {
  /** Batch ids carry it, so ids from before a restart never match new ones. */
  boot: string;
  seq: number;
  chain: Promise<void>;
  /** Writes still queued or running, per batch. */
  pending: Map<string, number>;
  /** Writes still queued or running, per event. */
  byEvent: Map<string, number>;
  failed: Map<string, Failed>;
  /** What to undo, per batch, if it fails (see ifSaveFails). */
  undo: Map<string, (() => void)[]>;
  /** A write failed: the snapshot holds changes Google refused, so read it all again. */
  resync: boolean;
};

declare global {
  var __campanellaWrites: State | undefined;
}

const context = new AsyncLocalStorage<Context>();

function state(): State {
  globalThis.__campanellaWrites ??= {
    boot: Math.random().toString(36).slice(2, 8),
    seq: 0,
    chain: Promise.resolve(),
    pending: new Map(),
    byEvent: new Map(),
    failed: new Map(),
    undo: new Map(),
    resync: false,
  };
  return globalThis.__campanellaWrites;
}

/** Failures are kept this long for the browser to collect. */
const FAILED_TTL = 30 * 60_000;

/**
 * Run an action's body. Google writes it makes go to the queue unless
 * `writeInline()` was called; `batch` names them, null when there were none.
 */
export async function withWrites<T>(fn: () => Promise<T>): Promise<{ value: T; batch: string | null }> {
  const ctx: Context = { batch: null, inline: false };
  const value = await context.run(ctx, fn);
  return { value, batch: ctx.batch };
}

/**
 * This action waits for Google: its caller has no way to hear of a failure
 * later (the organise page, opened from a Shortcut without a session).
 */
export function writeInline() {
  const ctx = context.getStore();
  if (ctx) ctx.inline = true;
}

/** Whether a write made now may go to the queue (inside `withWrites`, not inline). */
export function writesInBackground(): boolean {
  const ctx = context.getStore();
  return !!ctx && !ctx.inline;
}

/**
 * Queue a Google write touching `eventIds`. `send` performs it and may return
 * a function that stores Google's answer in the snapshot: it is called only if
 * no later write to the same events is still waiting, which would otherwise be
 * undone in the snapshot until its own turn.
 */
export function queueWrite(eventIds: string[], send: () => Promise<(() => void) | void>) {
  const s = state();
  const ctx = context.getStore();
  if (!ctx) throw new Error("queueWrite outside withWrites");
  if (ctx.batch === null) ctx.batch = `${s.boot}.${++s.seq}`;
  const batch = ctx.batch;
  s.pending.set(batch, (s.pending.get(batch) ?? 0) + 1);
  for (const id of eventIds) s.byEvent.set(id, (s.byEvent.get(id) ?? 0) + 1);

  s.chain = s.chain.then(async () => {
    let store: (() => void) | void = undefined;
    // After a failure the rest of its batch is dropped: those writes build on it.
    if (!s.failed.has(batch)) {
      try {
        store = await send();
      } catch (e) {
        const f = toFailure(e);
        s.failed.set(batch, { message: f.message, reconnect: f.kind === "reconnect", at: Date.now() });
        s.resync = true;
        console.error(`[campanella] background write failed (batch ${batch}):`, f.message);
        for (const fn of s.undo.get(batch) ?? []) {
          try {
            fn();
          } catch (err) {
            console.error("[campanella] undo after a failed write:", err);
          }
        }
      }
    }
    const left = (s.pending.get(batch) ?? 1) - 1;
    if (left > 0) s.pending.set(batch, left);
    else {
      s.pending.delete(batch);
      s.undo.delete(batch);
    }
    let later = false;
    for (const id of eventIds) {
      const n = (s.byEvent.get(id) ?? 1) - 1;
      if (n > 0) {
        s.byEvent.set(id, n);
        later = true;
      } else s.byEvent.delete(id);
    }
    if (store && !later) store();
  });
}

/**
 * Something of the app's own (SQLite) that this action changed along with
 * its Google writes: how to undo it if they fail. Without queued writes
 * (they went inline, or there were none) there is nothing left to fail.
 */
export function ifSaveFails(undo: () => void) {
  const ctx = context.getStore();
  if (!ctx || ctx.inline || ctx.batch === null) return;
  const s = state();
  // The batch may already have failed while the action was still running.
  if (s.failed.has(ctx.batch)) return undo();
  if (!s.pending.has(ctx.batch)) return;
  s.undo.set(ctx.batch, [...(s.undo.get(ctx.batch) ?? []), undo]);
}

/** Writes queued or running. */
export function writesPending(): number {
  let n = 0;
  for (const v of state().pending.values()) n += v;
  return n;
}

/** True once after a failed write, when nothing is queued any more: time to read Google again. */
export function takeResync(): boolean {
  const s = state();
  if (!s.resync || writesPending() > 0) return false;
  s.resync = false;
  return true;
}

export type BatchStatus = { pending: string[]; failed: { batch: string; message: string; reconnect: boolean }[] };

/** Where these batches stand: still saving, or failed (with why). Others are saved. */
export function batchStatus(batches: string[]): BatchStatus {
  const s = state();
  const now = Date.now();
  for (const [b, f] of s.failed) if (now - f.at > FAILED_TTL) s.failed.delete(b);
  return {
    pending: batches.filter((b) => s.pending.has(b)),
    failed: batches.flatMap((b) => {
      const f = s.failed.get(b);
      return f ? [{ batch: b, message: f.message, reconnect: f.reconnect }] : [];
    }),
  };
}
