import { isUnfilled, type Entry } from "./api";

export interface Period {
  label: string;
  start: string;
  end: string;
}

/** The two half-month reporting periods of a month (month is 0-based). */
export function monthHalves(year: number, month: number): [Period, Period] {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const name = new Date(year, month, 1).toLocaleDateString("en-US", { month: "short" });
  const last = new Date(year, month + 1, 0).getDate();
  return [
    { label: `${name} 1-15`, start: `${prefix}-01`, end: `${prefix}-15` },
    { label: `${name} 16-${last}`, start: `${prefix}-16`, end: `${prefix}-${last}` },
  ];
}

const inPeriod = (e: Entry, p: Period) => e.date >= p.start && e.date <= p.end;

/** Counts days, not entries. A day is written once all of its entries are. */
export function periodProgress(entries: Entry[], period: Period, today: string) {
  const inside = entries.filter((e) => inPeriod(e, period));
  const total = new Set(inside.map((e) => e.date)).size;
  const blank = new Set(inside.filter(isUnfilled).map((e) => e.date));
  const upcoming = [...blank].filter((d) => d > today).length;
  return { total, written: total - blank.size, upcoming };
}

/** The earliest blank entry up to today; with `after`, the next one past that entry. */
export function nextBlank(entries: Entry[], period: Period, today: string, after?: Entry): Entry | null {
  const order = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  return (
    entries
      .filter((e) => inPeriod(e, period) && e.date <= today && isUnfilled(e))
      .filter((e) => !after || order(e, after) > 0)
      .sort(order)[0] ?? null
  );
}

/** The work assignment of the latest entry before a date that has one. */
export function lastAssignment(entries: Entry[], before: string): string | null {
  const earlier = entries
    .filter((e) => e.date < before && e.work_assignment.trim() !== "")
    .sort((a, b) => b.date.localeCompare(a.date));
  return earlier[0]?.work_assignment ?? null;
}
