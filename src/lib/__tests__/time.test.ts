import { describe, expect, it } from "vitest";
import { addDays, daysAway, fromRome, isDateStr, startOfWeek, toRome, weekdayOf, formatDateLong, formatHours } from "../time";

describe("Europe/Rome conversions", () => {
  it("handles winter (UTC+1) and summer (UTC+2) offsets", () => {
    expect(fromRome("2026-12-03", "08:00").toISOString()).toBe("2026-12-03T07:00:00.000Z");
    expect(fromRome("2026-06-03", "08:00").toISOString()).toBe("2026-06-03T06:00:00.000Z");
  });

  it("is stable across DST changes", () => {
    // 29 March 2026: clocks go 02:00 → 03:00 in Rome.
    expect(fromRome("2026-03-29", "00:00").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(fromRome("2026-03-29", "12:00").toISOString()).toBe("2026-03-29T10:00:00.000Z");
    // 25 October 2026: clocks go 03:00 → 02:00.
    expect(fromRome("2026-10-25", "12:00").toISOString()).toBe("2026-10-25T11:00:00.000Z");
  });

  it("maps instants back to Rome wall-clock time", () => {
    expect(toRome("2026-12-03T23:30:00Z")).toEqual({ date: "2026-12-04", time: "00:30", minutes: 30 });
    expect(toRome("2026-07-01T06:15:00+00:00").time).toBe("08:15");
  });

  it("does calendar arithmetic on plain dates", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-12-03")).toBe(4);
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30");
    expect(formatDateLong("2026-12-03")).toBe("giovedì 3 dicembre");
  });
});

describe("isDateStr", () => {
  it("accepts real days only", () => {
    expect(isDateStr("2026-12-03")).toBe(true);
    expect(isDateStr("2028-02-29")).toBe(true);
    expect(isDateStr("2026-02-29")).toBe(false);
    expect(isDateStr("2026-02-31")).toBe(false);
    expect(isDateStr("2026-13-01")).toBe(false);
    expect(isDateStr("2026-12-3")).toBe(false);
    expect(isDateStr(undefined)).toBe(false);
  });
});

describe("formatHours", () => {
  it("speaks in minutes below an hour", () => {
    expect(formatHours(0.25)).toBe("15 min");
    expect(formatHours(1)).toBe("1 h");
    expect(formatHours(1.5)).toBe("1 h 30");
    expect(formatHours(2.75)).toBe("2 h 45");
  });
});

describe("daysAway", () => {
  it("counts the days from today, by name when next to it", () => {
    const today = "2026-10-05";
    expect(["2026-10-05", "2026-10-06", "2026-10-09", "2026-10-04", "2026-10-02"].map((d) => daysAway(d, today))).toEqual([
      "oggi",
      "domani",
      "tra 4 giorni",
      "ieri",
      "3 giorni fa",
    ]);
  });
});
