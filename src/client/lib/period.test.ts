import { expect, test } from "bun:test";
import type { Entry } from "./api";
import { lastAssignment, monthHalves, nextBlank, periodProgress } from "./period";

const e = (id: string, date: string, accomplishments = "", work_assignment = "") =>
  ({ id, date, accomplishments, work_assignment }) as Entry;
const [, late] = monthHalves(2026, 11);

test("monthHalves handles month lengths", () => {
  expect(late).toEqual({ label: "Dec 16-31", start: "2026-12-16", end: "2026-12-31" });
  expect(monthHalves(2028, 1)[1].end).toBe("2028-02-29");
});

test("periodProgress counts days, and blank future days as upcoming", () => {
  const entries = [
    e("a", "2026-12-15", "out of period"),
    e("b", "2026-12-16", "Did X"),
    e("c", "2026-12-17", "Did Y"),
    e("d", "2026-12-17"), // second entry, still blank: the day isn't written
    e("e", "2026-12-28"),
  ];
  expect(periodProgress(entries, late, "2026-12-23")).toEqual({ total: 3, written: 1, upcoming: 1 });
});

test("nextBlank goes in order, moves past the current entry, and never opens a future day", () => {
  const entries = [e("z", "2026-12-28"), e("b", "2026-12-18"), e("a", "2026-12-16"), e("c", "2026-12-18")];
  const next = (after?: Entry) => nextBlank(entries, late, "2026-12-23", after);
  expect(next()?.id).toBe("a");
  expect(next(entries[2])?.id).toBe("b");
  expect(next(entries[1])?.id).toBe("c");
  expect(next(entries[3])).toBeNull();
});

test("lastAssignment takes the latest earlier assignment", () => {
  const entries = [
    e("a", "2026-12-14", "", "Old task"),
    e("b", "2026-12-16", "", "API work"),
    e("c", "2026-12-17"),
    e("d", "2026-12-21", "", "Later"),
  ];
  expect(lastAssignment(entries, "2026-12-18")).toBe("API work");
  expect(lastAssignment(entries, "2026-12-14")).toBeNull();
});
