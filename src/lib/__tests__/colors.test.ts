import { describe, expect, it } from "vitest";
import { GOOGLE_COLORS, luminance, subjectColor, textOn } from "../colors";
import { subjectKey } from "../event-model";

const contrast = (a: string, b: string) => {
  const six = (h: string) => (h === "#fff" ? "#ffffff" : h);
  const [x, y] = [luminance(six(a))!, luminance(six(b))!].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("textOn", () => {
  it("picks the more readable of white and near-black", () => {
    expect(textOn("#d50000")).toBe("#fff"); // Pomodoro
    expect(textOn("#3f51b5")).toBe("#fff"); // Mirtillo
    expect(textOn("#f6bf26")).toBe("#1c1c1a"); // Banana
    expect(textOn("#33b679")).toBe("#1c1c1a"); // Salvia
  });

  it("keeps every Google colour at 4.5:1 or better", () => {
    for (const { hex } of Object.values(GOOGLE_COLORS)) {
      expect(contrast(hex, textOn(hex))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("falls back to white for colours it can't read", () => {
    expect(textOn("tomato")).toBe("#fff");
  });
});

describe("subjectColor", () => {
  it("gives common subjects their own colour, whatever the spelling", () => {
    expect(subjectColor("Matematica")).toBe(subjectColor("matematica "));
    expect(subjectColor("Scienze motorie")).not.toBe(subjectColor("scienze"));
    expect(subjectColor("Educazione fisica")).not.toBe(subjectColor("fisica"));
    expect(subjectKey("  Religióne  Cattolica")).toBe("religione cattolica");
  });

  it("keeps the same colour for an unknown subject", () => {
    expect(subjectColor("astronomia")).toBe(subjectColor("Astronomia"));
    expect(subjectColor("astronomia")).toMatch(/^#[0-9a-f]{6}$/);
  });
});
