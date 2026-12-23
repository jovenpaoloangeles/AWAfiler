import { expect, test } from "bun:test";
import { wellnessStreak, wellnessUsed, wellnessWarnings } from "./leave";

test("wellnessUsed counts one calendar year", () => {
  const dates = ["2026-12-28", "2026-12-29", "2027-01-04"];
  expect(wellnessUsed(dates, 2026)).toBe(2);
  expect(wellnessUsed(dates, 2027)).toBe(1);
});

test("weekends and holidays neither count nor break a streak", () => {
  // Thu 10, Fri 11, (weekend), Mon 14, Tue 15 December 2026
  const run = ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"];
  expect(wellnessStreak(run, {}, "2026-12-14")).toBe(4);
  const gap = ["2026-12-10", "2026-12-11", "2026-12-15"];
  expect(wellnessStreak(gap, {}, "2026-12-15")).toBe(1);
  expect(wellnessStreak(gap, { "2026-12-14": "Holiday" }, "2026-12-15")).toBe(3);
});

test("warnings appear only past the limits", () => {
  const three = ["2026-12-14", "2026-12-15", "2026-12-16"];
  expect(wellnessWarnings(three, {}, 3, "2026-12-16")).toEqual([]);
  expect(wellnessWarnings([...three, "2026-12-17"], {}, 3, "2026-12-17")).toEqual([
    "That's 4 wellness leave days in 2026. Your limit is 3.",
    "That's 4 wellness leave days in a row. The CSC limit is 3.",
  ]);
});
