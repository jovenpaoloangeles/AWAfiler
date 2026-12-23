/** CSC MC 1, s. 2026: at most 3 wellness leave days in a row. */
const MAX_IN_A_ROW = 3;

export function wellnessUsed(dates: string[], year: number): number {
  return dates.filter((d) => d.startsWith(`${year}-`)).length;
}

function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Wellness days in a row around `date`. Weekends and holidays neither count nor
 * break the run; any other day without wellness leave ends it.
 */
export function wellnessStreak(dates: string[], holidays: Record<string, string>, date: string): number {
  const marked = new Set(dates);
  const isOff = (d: string) => {
    const weekday = new Date(d + "T00:00:00Z").getUTCDay();
    return weekday === 0 || weekday === 6 || d in holidays;
  };
  const count = (step: 1 | -1) => {
    let n = 0;
    for (let d = addDays(date, step); isOff(d) || marked.has(d); d = addDays(d, step)) {
      if (!isOff(d)) n++;
    }
    return n;
  };
  return count(-1) + (marked.has(date) && !isOff(date) ? 1 : 0) + count(1);
}

/** Messages to show after marking `date`. They inform; they never block. */
export function wellnessWarnings(
  dates: string[],
  holidays: Record<string, string>,
  limit: number,
  date: string
): string[] {
  const year = Number(date.slice(0, 4));
  const used = wellnessUsed(dates, year);
  const streak = wellnessStreak(dates, holidays, date);
  const warnings: string[] = [];
  if (used > limit) warnings.push(`That's ${used} wellness leave days in ${year}. Your limit is ${limit}.`);
  if (streak > MAX_IN_A_ROW)
    warnings.push(`That's ${streak} wellness leave days in a row. The CSC limit is ${MAX_IN_A_ROW}.`);
  return warnings;
}
