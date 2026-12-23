import { beforeEach, describe, expect, test } from "bun:test";
import { api, getExportWarnings, isUnfilled, nextStatus, parseBackup, statusAfterSave } from "./api";

// bun has no localStorage; api.ts only needs getItem/setItem.
beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
});

describe("leave dates", () => {
  test("missing leave_dates in stored data reads as []", () => {
    localStorage.setItem(
      "awafiler-data",
      JSON.stringify({ version: 1, profile: {}, entries: [], context_documents: [] })
    );
    expect(api.getLeaveDates()).toEqual([]);
    api.addLeaveDate("2026-12-21");
    expect(api.getLeaveDates()).toEqual(["2026-12-21"]);
  });

  test("addLeaveDate dedupes and getLeaveDates sorts", () => {
    api.addLeaveDate("2026-12-22");
    api.addLeaveDate("2026-12-21");
    api.addLeaveDate("2026-12-22");
    expect(api.getLeaveDates()).toEqual(["2026-12-21", "2026-12-22"]);
  });

  test("removeLeaveDate removes, and is a no-op when absent", () => {
    api.addLeaveDate("2026-12-21");
    api.removeLeaveDate("2026-12-21");
    expect(() => api.removeLeaveDate("2026-12-25")).not.toThrow();
    expect(api.getLeaveDates()).toEqual([]);
  });

  test("leave dates never appear in getEntries", () => {
    api.addLeaveDate("2026-12-21");
    expect(api.getEntries({ start: "2026-12-01", end: "2026-12-31" })).toEqual([]);
  });
});

describe("planned entries", () => {
  test("isUnfilled treats whitespace as blank", () => {
    const e = api.createEntry({ date: "2026-12-02", status: "planned", accomplishments: "  \n " });
    expect(isUnfilled(e)).toBe(true);
    expect(isUnfilled({ ...e, accomplishments: "Did X" })).toBe(false);
  });

  test("statusAfterSave", () => {
    expect(statusAfterSave("planned", "")).toBe("planned");
    expect(statusAfterSave("planned", "   ")).toBe("planned");
    expect(statusAfterSave("planned", "Did X")).toBe("draft");
    expect(statusAfterSave("finalized", "Did X")).toBe("finalized");
    expect(statusAfterSave("draft", "")).toBe("draft");
  });

  test("ERP sync keeps a blank planned entry planned", () => {
    api.createEntry({ date: "2026-12-02", status: "planned" });
    api.upsertErpEntries([{ date: "2026-12-02", work_assignment: "Pass slip work" }]);
    const [e] = api.getEntries({ start: "2026-12-02", end: "2026-12-02" });
    expect(e.status).toBe("planned");
    expect(e.work_assignment).toBe("Pass slip work");
  });
});

test("nextStatus: planned → draft → finalized → draft", () => {
  expect(nextStatus("planned")).toBe("draft");
  expect(nextStatus("draft")).toBe("finalized");
  expect(nextStatus("finalized")).toBe("draft");
});

describe("holidays", () => {
  test("old data gets the PH defaults; add/remove persist", () => {
    localStorage.setItem(
      "awafiler-data",
      JSON.stringify({ version: 1, profile: {}, entries: [], context_documents: [] })
    );
    expect(api.getHolidays()["2026-12-25"]).toBe("Christmas Day");
    expect(api.getHolidays()["2027-08-30"]).toBe("National Heroes Day");
    api.removeHoliday("2026-12-25");
    api.addHoliday("2026-12-26");
    expect(api.getHolidays()["2026-12-25"]).toBeUndefined();
    expect(api.getHolidays()["2026-12-26"]).toBe("Holiday");
  });
});

test("getExportWarnings flags unfilled and holiday entries", () => {
  const a = api.createEntry({ date: "2026-12-25", status: "planned" });
  const b = { ...a, date: "2026-12-28", accomplishments: "Did X" };
  expect(getExportWarnings([b])).toBeNull();
  expect(getExportWarnings([a, b])).toEqual({ unfilled: ["2026-12-25"], holidays: ["2026-12-25"], leave: [] });
});

describe("data safety", () => {
  const KEY = "awafiler-data";

  test("parseBackup rejects files the app can't display", () => {
    const base = { version: 1, profile: {}, entries: [], context_documents: [] };
    expect(parseBackup(JSON.stringify(base)).leave_dates).toEqual([]);
    for (const bad of ["{", "null", '{"version":1}', JSON.stringify({ ...base, entries: [{ id: "a" }] }),
      JSON.stringify({ ...base, leave_dates: "x" }), JSON.stringify({ ...base, version: 2 })]) {
      expect(() => parseBackup(bad)).toThrow("valid AWAfiler backup");
    }
  });

  test("unreadable data is set aside and survives later saves", () => {
    localStorage.setItem(KEY, '{"version":1,"entr');
    expect(api.getEntries()).toEqual([]);
    api.createEntry({ date: "2026-12-02" });
    expect(api.getDamaged()).toEqual(['{"version":1,"entr']);

    localStorage.setItem(KEY, "second");
    expect(api.getDamaged()).toEqual(['{"version":1,"entr', "second"]);
    api.clearDamaged();
    expect(api.getDamaged()).toEqual([]);
  });

  test("restore keeps a copy of the replaced data", () => {
    api.createEntry({ date: "2026-12-02" });
    const before = localStorage.getItem(KEY);
    api.restoreData(parseBackup('{"version":1,"profile":{},"entries":[],"context_documents":[]}'));
    expect(api.getEntries()).toEqual([]);
    expect(api.getPreviousText()).toBe(before);
  });

  test("restore changes nothing when the safety copy doesn't fit", () => {
    api.createEntry({ date: "2026-12-02" });
    const data = api.getRawData();
    const before = localStorage.getItem(KEY);
    localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(() => api.restoreData({ ...data, entries: [] })).toThrow("unchanged");
    expect(localStorage.getItem(KEY)).toBe(before);
  });
});

test("getExportWarnings flags entries on either kind of leave", () => {
  const a = api.createEntry({ date: "2026-12-21", accomplishments: "Did X" });
  const b = api.createEntry({ date: "2026-12-22", accomplishments: "Did Y" });
  api.addLeaveDate("2026-12-21");
  api.addWellnessDate("2026-12-22");
  expect(getExportWarnings([a, b])).toEqual({
    unfilled: [],
    holidays: [],
    leave: ["2026-12-21", "2026-12-22"],
  });
});

describe("wellness leave", () => {
  test("old data gets no wellness days and a limit of 5", () => {
    localStorage.setItem(
      "awafiler-data",
      JSON.stringify({ version: 1, profile: {}, entries: [], context_documents: [] })
    );
    expect(api.getWellnessDates()).toEqual([]);
    expect(api.getWellnessLimit()).toBe(5);
  });

  test("a day is only one kind of leave", () => {
    api.addLeaveDate("2026-12-21");
    api.addWellnessDate("2026-12-21");
    expect([api.getLeaveDates(), api.getWellnessDates()]).toEqual([[], ["2026-12-21"]]);
    api.addLeaveDate("2026-12-21");
    expect([api.getLeaveDates(), api.getWellnessDates()]).toEqual([["2026-12-21"], []]);
  });

  test("the limit must be a whole number, 0 or higher", () => {
    api.setWellnessLimit(0);
    for (const bad of [-1, 2.5, NaN]) expect(() => api.setWellnessLimit(bad)).toThrow();
    expect(api.getWellnessLimit()).toBe(0);
  });
});

describe("notes for review", () => {
  const note = (date: string | null, work_assignment: string, accomplishments: string) => ({ date, work_assignment, accomplishments });
  const approve = (...dates: (string | null)[]) =>
    api.approveReviewNotes(api.getReviewNotes().filter((n) => dates.includes(n.date)).map((n) => n.id));
  const entries = () => api.getEntries().map((e) => [e.date, e.work_assignment, e.accomplishments, e.status]);

  test("notes stay out of entries until approved, one day at a time", () => {
    api.addReviewNotes([note("2026-12-21", "Docs", "- D"), note("2026-12-22", "API", "- A"), note(null, "X", "- x")]);
    expect(entries()).toEqual([]);
    expect(api.getReviewNotes().map((n) => n.date)).toEqual([null, "2026-12-21", "2026-12-22"]);
    expect(approve("2026-12-21")).toEqual({ created: 1, updated: 0, kept: 0 });
    expect(entries()).toEqual([["2026-12-21", "Docs", "- D", "draft"]]);
    expect(approve(null)).toEqual({ created: 0, updated: 0, kept: 0 });
    expect(api.getReviewNotes().map((n) => n.date)).toEqual([null, "2026-12-22"]);
  });

  test("approval fills blanks, never replaces text, and keeps notes it couldn't add", () => {
    api.createEntry({ date: "2026-12-16", status: "planned" });
    api.createEntry({ date: "2026-12-17", work_assignment: "Mine" });
    api.createEntry({ date: "2026-12-18", work_assignment: "Mine", accomplishments: "Mine", status: "finalized" });
    expect(["2026-12-16", "2026-12-18", "2026-12-21"].map(api.getDayState)).toEqual(["fill", "written", "new"]);
    api.addReviewNotes([note("2026-12-16", "API", "- A"), note("2026-12-17", "Other", "- B"), note("2026-12-18", "Other", "- C")]);
    expect(approve("2026-12-16", "2026-12-17", "2026-12-18")).toEqual({ created: 0, updated: 2, kept: 1 });
    expect(entries()).toEqual([
      ["2026-12-18", "Mine", "Mine", "finalized"],
      ["2026-12-17", "Mine", "- B", "draft"],
      ["2026-12-16", "API", "- A", "draft"],
    ]);
    expect(api.getReviewNotes().map((n) => n.accomplishments)).toEqual(["- C"]);
  });

  test("approving one note takes the others for that date with it", () => {
    api.addReviewNotes([note("2026-12-21", "Docs", "- D"), note(null, "Docs", "- E")]);
    const [undated, dated] = api.getReviewNotes();
    api.updateReviewNote(undated.id, { date: "2026-12-21" });
    api.approveReviewNotes([dated.id]);
    expect(entries()).toEqual([["2026-12-21", "Docs", "- D\n- E", "draft"]]);
    expect(api.getReviewNotes()).toEqual([]);
  });

  test("discard removes only the chosen notes, and backups keep the rest", () => {
    api.addReviewNotes([note("2026-12-21", "Docs", "- D"), note("2026-12-22", "API", "- A")]);
    api.discardReviewNotes([api.getReviewNotes()[0].id]);
    expect(parseBackup(api.getStoredText()).review_notes).toHaveLength(1);
  });
});

test("OpenRouter is used when its key is set, with the free router as default", () => {
  expect(api.getAiSettings()).toEqual({
    provider: null, hasGeminiKey: false, hasOpenRouterKey: false, openRouterModel: "openrouter/free",
  });
  api.setApiKey("Gemini", "g");
  expect(api.getAiSettings().provider).toBe("Gemini");
  api.setApiKey("OpenRouter", "o");
  api.setOpenRouterModel("a/b");
  expect(api.getAiSettings()).toMatchObject({ provider: "OpenRouter", openRouterModel: "a/b" });
  api.setApiKey("OpenRouter", null);
  expect(api.getAiSettings()).toMatchObject({ provider: "Gemini", hasOpenRouterKey: false });
});
