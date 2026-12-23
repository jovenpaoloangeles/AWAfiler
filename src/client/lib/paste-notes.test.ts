import { expect, test } from "bun:test";
import { mergeByDate, parseNotesReply } from "./paste-notes";

const today = "2026-12-23";
const dateOf = (date: string | null, date_text: string | null, notes: string) =>
  parseNotesReply(JSON.stringify([{ date, date_text, work_assignment: "Task", accomplishments: "- Did" }]), notes, today)[0].date;

test("a date must be backed by the notes", () => {
  expect(dateOf("2026-12-18", "Dec 18", "Dec 18: fixed login")).toBe("2026-12-18");
  expect(dateOf("2026-12-18", "2026-12-18", "2026-12-18 fixed login")).toBe("2026-12-18");
  expect(dateOf("2026-12-18", "Fri Dec 18 10:22:01 2026 +0800", "Date:   Fri Dec 18 10:22:01 2026 +0800")).toBe("2026-12-18");
  expect(dateOf("2026-12-18", "Dec 18", "fixed login")).toBeNull(); // not in the notes
  expect(dateOf("2026-12-19", "Dec 18", "Dec 18: fixed login")).toBeNull(); // different day
  expect(dateOf("2026-02-30", "Feb 30", "Feb 30: fixed login")).toBeNull(); // not a real date
  expect(dateOf(null, null, "fixed login")).toBeNull();
});

test("relative dates and weekday names count as no date", () => {
  expect(dateOf("2026-12-22", "yesterday", "yesterday fixed login")).toBeNull();
  expect(dateOf("2026-12-21", "Monday", "Monday fixed login")).toBeNull();
  expect(dateOf("2026-12-21", "2 days ago", "2 days ago fixed login")).toBeNull();
});

test("a missing year means the most recent such day", () => {
  expect(dateOf("2026-12-28", "Dec 28", "Dec 28: fixed login")).toBe("2025-12-28");
  expect(dateOf("2025-12-18", "12/18", "12/18 fixed login")).toBe("2026-12-18");
  expect(dateOf("2027-01-05", "Jan 5 2027", "Jan 5 2027 plan")).toBe("2027-01-05");
});

test("code fences are fine; unusable replies throw", () => {
  const item = '[{"date":null,"date_text":null,"work_assignment":"Task","accomplishments":""}]';
  expect(parseNotesReply("```json\n" + item + "\n```", "x", today)).toHaveLength(1);
  expect(parseNotesReply("Here you go:\n" + item + "\nDone!", "x", today)).toHaveLength(1);
  for (const bad of ["Sorry", "[]", "{}", "[null]"]) expect(() => parseNotesReply(bad, "x", today)).toThrow("try again");
});

test("mergeByDate joins the same date and keeps undated drafts apart", () => {
  const d = (date: string | null, work_assignment: string, accomplishments: string) => ({ date, work_assignment, accomplishments });
  expect(
    mergeByDate([d("2026-12-18", "API", "- A"), d(null, "X", "- x"), d("2026-12-16", "Docs", "- D"), d("2026-12-18", "API", "- B"), d(null, "Y", "- y")])
  ).toEqual([d(null, "X", "- x"), d(null, "Y", "- y"), d("2026-12-16", "Docs", "- D"), d("2026-12-18", "API", "- A\n- B")]);
});
