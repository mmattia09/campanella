import { describe, expect, it } from "vitest";
import { collectTasks, layoutDay, needsOutcome, type CalEvent } from "../event-model";
import { inferSchedule, periodsCovered, defaultSchedule } from "../schedule";

function ev(p: Partial<CalEvent> & { id: string }): CalEvent {
  return {
    title: p.id,
    colorId: null,
    allDay: false,
    date: "2026-12-03",
    endDate: "2026-12-03",
    start: null,
    end: null,
    startMin: 480,
    endMin: 540,
    startISO: "2026-12-03T07:00:00Z",
    endISO: "2026-12-03T08:00:00Z",
    text: "",
    meta: null,
    broken: false,
    recurring: false,
    location: null,
    htmlLink: null,
    kind: "altro",
    ...p,
  };
}

describe("layoutDay", () => {
  it("puts an added test beside the lesson it overlaps, lesson first", () => {
    const placed = layoutDay([
      ev({ id: "test", kind: "verifica", startMin: 540, endMin: 660 }),
      ev({ id: "mate", kind: "lezione", startMin: 540, endMin: 600 }),
      ev({ id: "storia", kind: "lezione", startMin: 600, endMin: 660 }),
      ev({ id: "dopo", kind: "lezione", startMin: 700, endMin: 760 }),
    ]);
    const by = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect(by.mate).toMatchObject({ col: 0, cols: 2 });
    expect(by.test).toMatchObject({ col: 1, cols: 2 });
    expect(by.storia).toMatchObject({ col: 0, cols: 2 });
    expect(by.dopo).toMatchObject({ col: 0, cols: 1 });
  });
});

describe("tasks", () => {
  it("adds up planned, done and remaining hours", () => {
    const events = [
      ev({ id: "due", allDay: true, meta: { v: 1, kind: "compito", tasks: [{ id: "t1", title: "Esercizi", hours: 3 }] } }),
      ev({ id: "s1", meta: { v: 1, kind: "sessione", allocations: [{ taskId: "t1", hours: 1, done: true }] } }),
      ev({ id: "b1", kind: "blocco", meta: { v: 1, allocations: [{ taskId: "t1", hours: 1.5 }] } }),
    ];
    const [t] = collectTasks(events);
    expect(t.planned).toBe(2.5);
    expect(t.doneHours).toBe(1);
    expect(t.remaining).toBe(0.5);
    expect(t.complete).toBe(false);
  });
});

describe("needsOutcome", () => {
  it("asks only about past app events without an outcome", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(needsOutcome(ev({ id: "a", kind: "verifica", meta: { v: 1, kind: "verifica" } }), now)).toBe(true);
    expect(
      needsOutcome(ev({ id: "b", kind: "verifica", meta: { v: 1, kind: "verifica", outcome: { status: "si", at: "x" } } }), now),
    ).toBe(false);
    expect(needsOutcome(ev({ id: "c", kind: "evento", endISO: "2026-12-04T08:00:00Z", meta: { v: 1, kind: "evento" } }), now)).toBe(false);
    expect(needsOutcome(ev({ id: "d", kind: "lezione" }), now)).toBe(false);
  });
});

describe("schedule", () => {
  it("infers periods from lessons and splits double lessons", () => {
    const s = inferSchedule([
      { weekday: 1, start: 480, end: 600 }, // 8–10 double lesson
      { weekday: 1, start: 600, end: 650 }, // 10–10:50
      { weekday: 1, start: 660, end: 720 }, // 11–12, after a break
    ]);
    expect(s[0].periods).toEqual([
      { start: "08:00", end: "09:00" },
      { start: "09:00", end: "10:00" },
      { start: "10:00", end: "10:50" },
      { start: "11:00", end: "12:00" },
    ]);
    expect(periodsCovered(s[0], 540, 660)).toEqual([2, 3]);
  });

  it("keeps defaults for days without lessons", () => {
    expect(inferSchedule([])[0]).toEqual(defaultSchedule()[0]);
  });
});
