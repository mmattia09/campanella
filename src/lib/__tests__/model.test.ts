import { describe, expect, it } from "vitest";
import { canEditEvent, classify, cleanTitle, collectTasks, layoutDay, describeCut, describeHours, lessonCuts, lowerFirst, needsOutcome, placeTasks, freeStarts, isOral, studyTitle, tasksByDay, type TaskProgress, onDay, type CalEvent } from "../event-model";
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
    expect(by.dopo).toMatchObject({ col: 0, cols: 1, over: false });
    // Drawn over both lessons in a narrow column, the test starts where each does.
    expect(by.test.over).toBe(true);
    expect([by.mate.covered, by.storia.covered]).toEqual([true, true]);
  });

  it("leaves the title of a lesson in view when what overlaps it starts later", () => {
    const placed = layoutDay([
      ev({ id: "mate", kind: "lezione", startMin: 480, endMin: 600 }),
      ev({ id: "test", kind: "verifica", startMin: 540, endMin: 600 }),
    ]);
    expect(placed.find((p) => p.event.id === "mate")).toMatchObject({ over: true, covered: false });
    // Two added events side by side are not a lesson and what covers it.
    const two = layoutDay([ev({ id: "a", kind: "evento" }), ev({ id: "b", kind: "evento" })]);
    expect(two.every((p) => !p.over && !p.covered)).toBe(true);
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

describe("calendar conventions", () => {
  const base = ev({ id: "x" });
  const kindOf = (title: string, p: Partial<CalEvent> = {}) => classify({ ...base, title, ...p });

  it("reads bracketed titles as lessons and strips the brackets", () => {
    expect(kindOf("[ matematica ]")).toBe("lezione");
    expect(cleanTitle("[ lab. informatica ]")).toBe("lab. informatica");
    expect(cleanTitle("Assemblea")).toBe("Assemblea");
  });

  it("tells breaks, homework blocks and tests apart", () => {
    expect(kindOf("[ ricreazione ]", { recurring: true })).toBe("pausa");
    expect(kindOf("[ homework ]", { recurring: true })).toBe("blocco");
    expect(kindOf(" [ study ]")).toBe("blocco");
    expect(kindOf("verifica lab. di fisica", { recurring: true })).toBe("verifica");
    expect(kindOf("prova b")).toBe("verifica");
    expect(kindOf("interrogazione storia")).toBe("verifica");
    expect(kindOf("rassegna")).toBe("altro");
    expect(kindOf("supplenza")).toBe("supplenza");
    expect(kindOf("[ supplenza ]", { recurring: true })).toBe("supplenza");
  });

  it("splits a double lesson where single lessons end on other days", () => {
    const s = inferSchedule([
      { weekday: 1, start: 460, end: 565 }, // 07:40–09:25 double
      { weekday: 2, start: 460, end: 515 }, // 07:40–08:35
      { weekday: 2, start: 515, end: 565 }, // 08:35–09:25
    ]);
    expect(s[0].periods).toEqual([
      { start: "07:40", end: "08:35" },
      { start: "08:35", end: "09:25" },
    ]);
  });
});

describe("tests and substitutions over lessons", () => {
  const lesson = (id: string, startMin: number, endMin: number) => ev({ id, kind: "lezione", recurring: true, startMin, endMin });
  const day = [lesson("mate", 460, 515), lesson("storia", 515, 565), lesson("inglese", 575, 625)];

  it("replaces the lessons it overlaps, not the others", () => {
    const test = ev({ id: "v", kind: "verifica", startMin: 460, endMin: 565 });
    expect(lessonCuts(test, [...day, test]).map((c) => c.lesson.id)).toEqual(["mate", "storia"]);
  });

  it("leaves a lesson occurrence renamed into a test alone", () => {
    const renamed = ev({ id: "v", kind: "verifica", recurring: true, startMin: 460, endMin: 515 });
    expect(lessonCuts(renamed, day)).toEqual([]);
  });

  it("asks about substitutions too, once they are over", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(needsOutcome(ev({ id: "s", kind: "supplenza" }), now)).toBe(true);
    expect(needsOutcome(ev({ id: "e", kind: "evento" }), now)).toBe(false);
  });
});

describe("onDay", () => {
  // 22:00 on the 3rd to 02:00 on the 4th, Rome time (UTC+1 in December).
  const night = ev({
    id: "night",
    date: "2026-12-03",
    endDate: "2026-12-04",
    start: "22:00",
    end: "02:00",
    startMin: 22 * 60,
    endMin: 24 * 60,
    startISO: "2026-12-03T21:00:00Z",
    endISO: "2026-12-04T01:00:00Z",
  });

  it("keeps an event that starts and ends on the day as it is", () => {
    const e = ev({ id: "a" });
    expect(onDay(e, "2026-12-03")).toBe(e);
  });

  it("clips an event across midnight to each day's part", () => {
    expect(onDay(night, "2026-12-03")).toMatchObject({ startMin: 22 * 60, endMin: 24 * 60 });
    expect(onDay(night, "2026-12-04")).toMatchObject({ startMin: 0, endMin: 2 * 60 });
  });

  it("covers the whole of a day in the middle", () => {
    const long = { ...night, endDate: "2026-12-05", endISO: "2026-12-05T01:00:00Z" };
    expect(onDay(long, "2026-12-04")).toMatchObject({ startMin: 0, endMin: 24 * 60 });
  });
});

describe("ignored outcomes", () => {
  it("stops asking once the user chose to ignore", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    const ignored = ev({ id: "v", kind: "verifica", meta: { v: 1, kind: "verifica", outcome: { status: "ignorato", at: "2026-12-03T11:00:00Z" } } });
    expect(needsOutcome(ignored, now)).toBe(false);
  });
});

describe("lessonCuts", () => {
  // A two-hour lesson, 09:00–11:00.
  const lesson = ev({ id: "l", title: "[Storia]", kind: "lezione", recurring: true, start: "09:00", end: "11:00", startMin: 540, endMin: 660 });
  const sub = (startMin: number, endMin: number, p: Partial<CalEvent> = {}) => ev({ id: "s", kind: "supplenza", startMin, endMin, ...p });

  it("deletes a lesson the event covers whole", () => {
    const [cut] = lessonCuts(sub(540, 660), [lesson]);
    expect(cut.keep).toEqual([]);
    expect(describeCut(cut)).toBe("Storia 09:00–11:00: eliminata");
  });

  it("shortens a lesson covered at the start or at the end", () => {
    expect(lessonCuts(sub(540, 600), [lesson])[0].keep).toEqual([{ start: "10:00", end: "11:00" }]);
    expect(lessonCuts(sub(600, 700), [lesson])[0].keep).toEqual([{ start: "09:00", end: "10:00" }]);
  });

  it("splits a lesson covered in the middle", () => {
    const [cut] = lessonCuts(sub(570, 630), [lesson]);
    expect(cut.keep).toEqual([
      { start: "09:00", end: "09:30" },
      { start: "10:30", end: "11:00" },
    ]);
    expect(describeCut(cut)).toBe("Storia 09:00–11:00: resta 09:00–09:30 e 10:30–11:00");
  });

  it("drops leftovers shorter than a quarter of an hour", () => {
    expect(lessonCuts(sub(545, 660), [lesson])[0].keep).toEqual([]);
  });

  it("frees the whole day for an all-day event", () => {
    const trip = ev({ id: "g", kind: "evento", allDay: true, startMin: 0, endMin: 1440 });
    expect(lessonCuts(trip, [lesson])[0].keep).toEqual([]);
  });

  it("keeps lessons holding tasks and those on other days", () => {
    const withTask = { ...lesson, meta: { v: 1 as const, tasks: [{ id: "t", title: "Esercizi", hours: 1, done: false }] } } as unknown as CalEvent;
    expect(lessonCuts(sub(540, 600), [withTask])[0].locked).toBe(true);
    expect(lessonCuts(sub(540, 600, { date: "2026-12-04", endDate: "2026-12-04" }), [lesson])).toEqual([]);
  });

  it("never cuts for lessons or homework blocks", () => {
    expect(lessonCuts(ev({ id: "b", kind: "blocco", startMin: 540, endMin: 600 }), [lesson])).toEqual([]);
  });
});

describe("lowerFirst", () => {
  it("starts titles in lower case but keeps acronyms", () => {
    expect(lowerFirst("Verifica di Storia")).toBe("verifica di Storia");
    expect(lowerFirst("  Èlite")).toBe("èlite");
    expect(lowerFirst("PCTO in azienda")).toBe("PCTO in azienda");
    expect(lowerFirst("A scuola")).toBe("a scuola");
  });
});

describe("tasksByDay", () => {
  const t = (id: string, dueDate: string, subject?: string) => ({ id, dueDate, subject }) as unknown as TaskProgress;
  it("puts overdue tasks first, then one group per day in order", () => {
    const groups = tasksByDay([t("c", "2026-12-16"), t("a", "2026-12-10"), t("b", "2026-12-14", "storia"), t("d", "2026-12-14", "arte")], "2026-12-14");
    expect(groups.map((g) => [g.day, g.tasks.map((x) => x.id)])).toEqual([
      ["late", ["a"]],
      ["2026-12-14", ["d", "b"]],
      ["2026-12-16", ["c"]],
    ]);
  });
});

describe("placeTasks", () => {
  const day = [
    ev({ id: "own", allDay: true, kind: "compito", startMin: 0, endMin: 1440 }),
    ev({ id: "mate2", title: "Matematica", kind: "lezione", startMin: 600, endMin: 660 }),
    ev({ id: "mate1", title: "matematica", kind: "lezione", startMin: 480, endMin: 540 }),
    ev({ id: "test", title: "verifica di storia", kind: "verifica", startMin: 540, endMin: 600, meta: { v: 1, subject: "storia" } }),
  ];
  const t = (id: string, eventId: string, subject?: string) => ({ id, eventId, subject });

  it("puts a task in its own event, else in the first lesson of its subject", () => {
    const { byEvent, rest } = placeTasks(day, [
      t("a", "own", "Matemàtica "),
      t("b", "test"),
      t("c", "own", "storia"),
      t("d", "own", "inglese"),
      t("e", "own"),
    ]);
    expect(byEvent.get("mate1")?.map((x) => x.id)).toEqual(["a"]);
    expect(byEvent.get("test")?.map((x) => x.id)).toEqual(["b", "c"]);
    expect(byEvent.has("mate2")).toBe(false);
    expect(rest.map((x) => x.id)).toEqual(["d", "e"]);
  });
});

describe("freeStarts", () => {
  it("offers the half hours where the session fits between busy times", () => {
    // Busy 14:00–15:00 and 16:00–17:00; 1 h from 13:40 to 19:00.
    const starts = freeStarts([[840, 900], [960, 1020]], 820, 1140, 60);
    expect(starts).toEqual([900, 1020, 1050, 1080]);
  });

  it("finds nothing when the session is longer than every gap", () => {
    expect(freeStarts([[900, 960]], 870, 1000, 60)).toEqual([]);
  });
});

describe("isOral", () => {
  it("knows an interrogazione by its mark or its name, only among tests", () => {
    const oral = (p: Partial<CalEvent>) => isOral(ev({ id: "x", kind: "verifica", ...p }));
    expect(oral({ title: "orale di storia", meta: { v: 1, kind: "verifica", oral: true } })).toBe(true);
    expect(oral({ title: "interrogazione di storia" })).toBe(true);
    expect(oral({ title: "verifica di storia" })).toBe(false);
    // Added as a written test: its title doesn't change that.
    expect(oral({ title: "verifica e interrogazioni", meta: { v: 1, kind: "verifica", oral: false } })).toBe(false);
    expect(oral({ title: "interrogazione", kind: "evento" })).toBe(false);
  });
});

describe("canEditEvent", () => {
  it("takes tests, substitutions and events, not a series, tasks or a broken block", () => {
    expect(canEditEvent(ev({ id: "x", kind: "verifica" }))).toBe(true);
    expect(canEditEvent(ev({ id: "x", kind: "evento" }))).toBe(true);
    expect(canEditEvent(ev({ id: "x", kind: "verifica", recurring: true }))).toBe(false);
    expect(canEditEvent(ev({ id: "x", kind: "verifica", broken: true }))).toBe(false);
    expect(canEditEvent(ev({ id: "x", kind: "lezione" }))).toBe(false);
    expect(canEditEvent(ev({ id: "x", kind: "compito" }))).toBe(false);
  });
});

describe("studyTitle", () => {
  it("names the test by its title, or by its subject when the title is something else", () => {
    const of = (title: string, subject?: string, oral?: boolean) => studyTitle(ev({ id: "x", kind: "verifica", title, meta: { v: 1, kind: "verifica", subject, oral } }));
    expect(of("Verifica di fisica", "fisica")).toBe("studiare per la verifica di fisica");
    expect(of("interrogazione di storia", "storia")).toBe("studiare per l'interrogazione di storia");
    expect(of("test sulle forze", "fisica")).toBe("studiare per la verifica di fisica");
    expect(of("orale", undefined, true)).toBe("studiare per l'interrogazione");
  });
});

describe("describeHours", () => {
  it("says what is done and what is left to plan", () => {
    expect(describeHours({ hours: 2, doneHours: 0, planned: 0, remaining: 2 })).toBe("2 h · da pianificare");
    expect(describeHours({ hours: 2, doneHours: 0, planned: 1, remaining: 1 })).toBe("2 h · 1 h da pianificare");
    expect(describeHours({ hours: 2, doneHours: 0.5, planned: 2, remaining: 0 })).toBe("30 min di 2 h fatti · tutto pianificato");
  });
});
