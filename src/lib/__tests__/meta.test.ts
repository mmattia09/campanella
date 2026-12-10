import { describe, expect, it } from "vitest";
import { buildDescription, parseDescription, updateDescription } from "../meta";

describe("description block", () => {
  it("leaves descriptions without a block untouched", () => {
    expect(parseDescription("Portare il libro")).toEqual({ text: "Portare il libro", meta: null, broken: false });
    expect(parseDescription(undefined).text).toBe("");
  });

  it("round-trips meta and keeps the user's text", () => {
    const desc = buildDescription("Capitoli 3-4\nPortare la calcolatrice", { v: 1, kind: "verifica", subject: "Fisica" });
    expect(desc).toContain("--- campanella ---");
    const p = parseDescription(desc);
    expect(p.text).toBe("Capitoli 3-4\nPortare la calcolatrice");
    expect(p.meta).toMatchObject({ kind: "verifica", subject: "Fisica" });
  });

  it("reads a block that Google's web editor turned into HTML", () => {
    const html =
      'Ripasso<br><br>--- campanella ---<br>{&quot;v&quot;:1,&quot;kind&quot;:&quot;evento&quot;}<br>--- /campanella ---<br>aggiunto dopo';
    const p = parseDescription(html);
    expect(p.meta?.kind).toBe("evento");
    expect(p.text).toBe("Ripasso\naggiunto dopo");
  });

  it("never loses free text when updating", () => {
    const first = buildDescription("Testo mio", { v: 1, kind: "evento" });
    const withNote = first + "\nnota scritta dopo il blocco";
    const next = updateDescription(withNote, (m) => ({ ...m, outcome: { status: "si", at: "2026-12-01T10:00:00Z" } }));
    const p = parseDescription(next);
    expect(p.text).toContain("Testo mio");
    expect(p.text).toContain("nota scritta dopo il blocco");
    expect(p.meta?.outcome?.status).toBe("si");
  });

  it("refuses to overwrite a broken block", () => {
    const broken = "ciao\n--- campanella ---\n{non json\n--- /campanella ---";
    expect(parseDescription(broken).broken).toBe(true);
    expect(() => updateDescription(broken, (m) => m)).toThrow(/danneggiato/);
  });

  it("drops the block when meta becomes empty", () => {
    const desc = buildDescription("solo testo", { v: 1, kind: "evento" });
    expect(updateDescription(desc, () => null)).toBe("solo testo");
  });

  it("leaves emptied lists out of the block", () => {
    const desc = buildDescription("", { v: 1, kind: "verifica", tasks: [], allocations: [] });
    expect(desc).not.toContain("tasks");
    expect(parseDescription(desc).meta).toEqual({ v: 1, kind: "verifica" });
  });
});
