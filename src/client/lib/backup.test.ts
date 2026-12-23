import { expect, test } from "bun:test";
import type { Entry } from "./api";
import { backupReminder } from "./backup";

const now = new Date("2026-12-23T08:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
const entries = (n: number) => [{ created_at: daysAgo(n) }, { created_at: daysAgo(0) }] as Entry[];

test("backupReminder waits 14 days", () => {
  expect(backupReminder([], null, now)).toBeNull();
  expect(backupReminder(entries(13), null, now)).toBeNull();
  expect(backupReminder(entries(14), null, now)).toBe("Never backed up");
  expect(backupReminder(entries(60), daysAgo(13), now)).toBeNull();
  expect(backupReminder(entries(60), daysAgo(14), now)).toBe("Last backup: 14 days ago");
});
