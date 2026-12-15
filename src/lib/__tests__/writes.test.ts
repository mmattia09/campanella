import { describe, expect, it } from "vitest";
import { GoogleError } from "../google";
import { batchStatus, ifSaveFails, queueWrite, takeResync, withWrites, writeInline, writesInBackground, writesPending } from "../writes";

const settled = async () => {
  while (writesPending() > 0) await new Promise((r) => setTimeout(r, 1));
};

describe("write queue", () => {
  it("answers before Google, then sends the writes in order", async () => {
    const sent: string[] = [];
    let open!: () => void;
    const google = new Promise<void>((r) => (open = r));
    const { value, batch } = await withWrites(async () => {
      queueWrite(["a"], async () => {
        await google;
        sent.push("one");
      });
      queueWrite(["b"], async () => void sent.push("two"));
      return 42;
    });
    expect(value).toBe(42);
    expect(sent).toEqual([]);
    expect(batchStatus([batch!]).pending).toEqual([batch]);
    open();
    await settled();
    expect(sent).toEqual(["one", "two"]);
    expect(batchStatus([batch!])).toEqual({ pending: [], failed: [] });
  });

  it("names no batch when nothing was queued", async () => {
    expect((await withWrites(async () => null)).batch).toBeNull();
  });

  it("writes inline when asked to", async () => {
    await withWrites(async () => {
      expect(writesInBackground()).toBe(true);
      writeInline();
      expect(writesInBackground()).toBe(false);
    });
    expect(writesInBackground()).toBe(false);
  });

  it("stores Google's answer only for the last write to an event", async () => {
    const stored: string[] = [];
    await withWrites(async () => {
      queueWrite(["e"], async () => () => void stored.push("first"));
      queueWrite(["e"], async () => () => void stored.push("second"));
    });
    await settled();
    expect(stored).toEqual(["second"]);
  });

  it("on a failure skips the rest of the batch, undoes, and asks for a full read", async () => {
    const sent: string[] = [];
    const undone: string[] = [];
    const { batch } = await withWrites(async () => {
      queueWrite(["x"], async () => {
        throw new GoogleError("Google Calendar non risponde.");
      });
      queueWrite(["y"], async () => void sent.push("after"));
      ifSaveFails(() => undone.push("inbox item"));
    });
    const other = await withWrites(async () => queueWrite(["z"], async () => void sent.push("other batch")));
    await settled();
    expect(sent).toEqual(["other batch"]);
    expect(undone).toEqual(["inbox item"]);
    expect(batchStatus([batch!, other.batch!])).toEqual({
      pending: [],
      failed: [{ batch, message: "Google Calendar non risponde.", reconnect: false }],
    });
    expect(takeResync()).toBe(true);
    expect(takeResync()).toBe(false);
  });

  it("forgets undo steps once a batch is saved", async () => {
    const undone: string[] = [];
    await withWrites(async () => {
      queueWrite(["k"], async () => {});
      ifSaveFails(() => undone.push("no"));
    });
    await settled();
    expect(undone).toEqual([]);
    // Outside a batch there is nothing to undo.
    await withWrites(async () => ifSaveFails(() => undone.push("no")));
    expect(undone).toEqual([]);
  });
});
