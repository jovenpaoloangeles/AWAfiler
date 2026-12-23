import { mergeByDate, type NoteDraft } from "./paste-notes";

/** OpenRouter's router that picks an available free model for each request. */
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

export type AIProvider = "OpenRouter" | "Gemini";

// ── Data model ──────────────────────────────────────────────

export interface Entry {
  id: string;
  expected_output: string;
  work_assignment: string;
  date: string;
  accomplishments: string;
  duration_days: number;
  status: "planned" | "draft" | "finalized";
  ai_generated: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: number;
  name: string;
  position: string;
  division: string;
  approver_name: string | null;
  approver_title: string | null;
  created_at: string;
  erp_username: string;
}

export interface ContextDoc {
  id: string;
  title: string;
  type: string;
  created_at: string;
}

export interface EntriesParams {
  month?: string;
  start?: string;
  end?: string;
  status?: string;
}

export interface ReviewNote extends NoteDraft {
  id: string;
}

interface AppData {
  version: 1;
  profile: {
    name: string;
    position: string;
    division: string;
    approver_name: string | null;
    approver_title: string | null;
    gemini_api_key: string | null;
    /** Missing in data saved before OpenRouter support. */
    openrouter_api_key?: string | null;
    openrouter_model?: string;
    erp_username: string;

  };
  entries: Entry[];
  /** Leave days (YYYY-MM-DD). Kept apart from entries so exports never see them. */
  leave_dates: string[];
  /** Wellness leave days (YYYY-MM-DD). A day is in this list or leave_dates, never both. */
  wellness_dates: string[];
  /** Wellness leave days allowed per calendar year. */
  wellness_leave_limit: number;
  /** Sorted notes waiting for approval. Kept apart from entries so the calendar and exports never see them. */
  review_notes?: ReviewNote[];
  /** Holidays (YYYY-MM-DD → name). Seeded with PH_HOLIDAYS; user can add/remove. */
  holidays: Record<string, string>;
  context_documents: Array<{
    id: string;
    title: string;
    content: string;
    type: string;
    created_at: string;
  }>;
}

// ponytail: hardcoded; add the next year's list when Malacañang publishes it.
/** Official PH holidays: Proc. 1006 s.2025 (+1189, 1264 for Eid) and Proc. 1427 s.2026. */
export const PH_HOLIDAYS: Record<string, string> = {
  "2026-01-01": "New Year's Day",
  "2026-02-17": "Chinese New Year",
  "2026-03-20": "Eid'l Fitr",
  "2026-04-02": "Maundy Thursday",
  "2026-04-03": "Good Friday",
  "2026-04-04": "Black Saturday",
  "2026-04-09": "Araw ng Kagitingan",
  "2026-05-01": "Labor Day",
  "2026-05-27": "Eid'l Adha",
  "2026-06-12": "Independence Day",
  "2026-08-21": "Ninoy Aquino Day",
  "2026-08-31": "National Heroes Day",
  "2026-11-01": "All Saints' Day",
  "2026-11-02": "All Souls' Day",
  "2026-11-30": "Bonifacio Day",
  "2026-12-08": "Immaculate Conception",
  "2026-12-24": "Christmas Eve",
  "2026-12-25": "Christmas Day",
  "2026-12-30": "Rizal Day",
  "2026-12-31": "Last Day of the Year",
  // 2027 Eid dates not yet proclaimed — add via the calendar menu.
  "2027-01-01": "New Year's Day",
  "2027-02-06": "Chinese New Year",
  "2027-03-25": "Maundy Thursday",
  "2027-03-26": "Good Friday",
  "2027-03-27": "Black Saturday",
  "2027-04-09": "Araw ng Kagitingan",
  "2027-05-01": "Labor Day",
  "2027-06-12": "Independence Day",
  "2027-08-21": "Ninoy Aquino Day",
  "2027-08-30": "National Heroes Day",
  "2027-11-01": "All Saints' Day",
  "2027-11-02": "All Souls' Day",
  "2027-11-30": "Bonifacio Day",
  "2027-12-08": "Immaculate Conception",
  "2027-12-24": "Christmas Eve",
  "2027-12-25": "Christmas Day",
  "2027-12-30": "Rizal Day",
  "2027-12-31": "Last Day of the Year",
};

const DEFAULT_WELLNESS_LIMIT = 5;

const STORAGE_KEY = "awafiler-data";
const DAMAGED_KEY = "awafiler-data-damaged";
const PREVIOUS_KEY = "awafiler-data-previous";

function createEmptyData(): AppData {
  return {
    version: 1,
    profile: {
      name: "",
      position: "",
      division: "",
      approver_name: null,
      approver_title: null,
      gemini_api_key: null,
      erp_username: "",
    },
    entries: [],
    leave_dates: [],
    wellness_dates: [],
    wellness_leave_limit: DEFAULT_WELLNESS_LIMIT,
    holidays: { ...PH_HOLIDAYS },
    context_documents: [],
  };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
const hasStrings = (v: unknown, keys: string[]) =>
  isObject(v) && keys.every((k) => typeof v[k] === "string");

const isWellnessLimit = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

/** Checks everything the screens rely on. Fields added after the first release may be missing. */
function isAppData(d: unknown): d is AppData {
  return (
    isObject(d) &&
    d.version === 1 &&
    isObject(d.profile) &&
    Array.isArray(d.entries) &&
    d.entries.every(
      (e) =>
        hasStrings(e, ["id", "date", "work_assignment", "accomplishments"]) &&
        Object.hasOwn(STATUS_LABEL, e.status)
    ) &&
    Array.isArray(d.context_documents) &&
    d.context_documents.every((c) => hasStrings(c, ["id", "title", "content", "type", "created_at"])) &&
    (d.leave_dates === undefined || isStringArray(d.leave_dates)) &&
    (d.wellness_dates === undefined || isStringArray(d.wellness_dates)) &&
    (d.wellness_leave_limit === undefined || isWellnessLimit(d.wellness_leave_limit)) &&
    (d.review_notes === undefined ||
      (Array.isArray(d.review_notes) &&
        d.review_notes.every(
          (n) =>
            hasStrings(n, ["id", "work_assignment", "accomplishments"]) &&
            (n.date === null || typeof n.date === "string")
        ))) &&
    (d.holidays === undefined ||
      (isObject(d.holidays) && Object.values(d.holidays).every((v) => typeof v === "string")))
  );
}

/** Parse stored or backup text, filling in fields added after it was saved. Null if it isn't ours. */
function parseData(text: string): AppData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isAppData(parsed)) return null;
  parsed.leave_dates ??= []; // data saved before leave planning existed
  parsed.wellness_dates ??= []; // data saved before wellness leave existed
  parsed.wellness_leave_limit ??= DEFAULT_WELLNESS_LIMIT;
  parsed.holidays ??= { ...PH_HOLIDAYS }; // data saved before holidays existed
  return parsed;
}

/** Validate a backup file's text. Throws a message fit for the user. */
export function parseBackup(text: string): AppData {
  const data = parseData(text);
  if (!data) throw new Error("This isn't a valid AWAfiler backup. Nothing was changed.");
  return data;
}

const damagedKey = (n: number) => (n === 1 ? DAMAGED_KEY : `${DAMAGED_KEY}-${n}`);

/** Move unreadable data to its own key so the next save can't destroy it. */
function setAsideDamaged(raw: string): void {
  let n = 1;
  while (localStorage.getItem(damagedKey(n)) !== null) n++;
  // Remove first: a large text may not fit in storage twice.
  localStorage.removeItem(STORAGE_KEY);
  try {
    localStorage.setItem(damagedKey(n), raw);
  } catch (err) {
    localStorage.setItem(STORAGE_KEY, raw);
    throw err;
  }
}

function readData(): AppData {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return createEmptyData();
  const data = parseData(raw);
  if (data) return data;
  setAsideDamaged(raw);
  return createEmptyData();
}

function writeData(data: AppData): void {
  const text = JSON.stringify(data);
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch (err) {
    // Storage is full: current work matters more than the copy from before the last restore.
    if (localStorage.getItem(PREVIOUS_KEY) === null) throw err;
    localStorage.removeItem(PREVIOUS_KEY);
    localStorage.setItem(STORAGE_KEY, text);
  }
}

// ── Entries ─────────────────────────────────────────────────

function filterEntries(entries: Entry[], params?: EntriesParams): Entry[] {
  let result = [...entries];
  if (params?.month) {
    result = result.filter((e) => e.date.startsWith(params.month!));
  }
  if (params?.status) {
    result = result.filter((e) => e.status === params.status);
  }
  if (params?.start) {
    result = result.filter((e) => e.date >= params.start!);
  }
  if (params?.end) {
    result = result.filter((e) => e.date <= params.end!);
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}

/** An entry still waiting for its accomplishments. */
export function isUnfilled(entry: Entry): boolean {
  return entry.accomplishments.trim() === "";
}

export interface ExportWarnings {
  unfilled: string[];
  holidays: string[];
  leave: string[];
}

/** The entry on a date that pasted notes can add to: the first one with a blank field. */
function findFillable(entries: Entry[], date: string): Entry | undefined {
  return entries.find((e) => e.date === date && (isUnfilled(e) || e.work_assignment.trim() === ""));
}

/** Add drafts to `data`, one entry per date. Fills blank fields only; never replaces text. */
function applyDrafts(data: AppData, drafts: NoteDraft[]) {
  const now = new Date().toISOString();
  const result = { created: 0, updated: 0, skipped: new Set<string>() };

  for (const { date, work_assignment, accomplishments } of mergeByDate(drafts)) {
    if (!date) continue;
    const existing = findFillable(data.entries, date);
    const fillsAssignment = work_assignment.trim() !== "" && existing?.work_assignment.trim() === "";
    const fillsAccomplishments = accomplishments.trim() !== "" && !!existing && isUnfilled(existing);
    if (existing && (fillsAssignment || fillsAccomplishments)) {
      if (fillsAssignment) existing.work_assignment = work_assignment;
      if (fillsAccomplishments) {
        existing.accomplishments = accomplishments;
        existing.expected_output = accomplishments; // the entry form keeps these two the same
      }
      existing.status = existing.status === "planned" && isUnfilled(existing) ? "planned" : "draft";
      existing.ai_generated = 1;
      existing.updated_at = now;
      result.updated++;
    } else if (data.entries.some((e) => e.date === date)) {
      result.skipped.add(date);
    } else {
      data.entries.push({
        id: crypto.randomUUID(),
        expected_output: accomplishments,
        work_assignment,
        date,
        accomplishments,
        duration_days: 1,
        status: "draft",
        ai_generated: 1,
        created_at: now,
        updated_at: now,
      });
      result.created++;
    }
  }
  return result;
}

/** Dates an export should warn about: entries with no accomplishments, and entries on holidays or leave. */
export function getExportWarnings(entries: Entry[]): ExportWarnings | null {
  const { holidays, leave_dates, wellness_dates } = readData();
  const leaveDays = new Set([...leave_dates, ...wellness_dates]);
  const unfilled = entries.filter(isUnfilled).map((e) => e.date);
  const onHoliday = [...new Set(entries.filter((e) => holidays[e.date]).map((e) => e.date))];
  const onLeave = [...new Set(entries.filter((e) => leaveDays.has(e.date)).map((e) => e.date))];
  return unfilled.length || onHoliday.length || onLeave.length
    ? { unfilled, holidays: onHoliday, leave: onLeave }
    : null;
}

/** A planned day becomes a draft once its accomplishments are written. */
export function statusAfterSave(status: Entry["status"], accomplishments: string): Entry["status"] {
  return status === "planned" && accomplishments.trim() !== "" ? "draft" : status;
}

/** Status badge click: planned → draft, then draft ↔ finalized. */
export function nextStatus(status: Entry["status"]): Entry["status"] {
  return status === "draft" ? "finalized" : "draft";
}

export const STATUS_LABEL: Record<Entry["status"], string> = {
  planned: "Planned",
  draft: "Draft",
  finalized: "Finalized",
};

export const STATUS_BADGE_VARIANT: Record<Entry["status"], "outline" | "secondary" | "default"> = {
  planned: "outline",
  draft: "secondary",
  finalized: "default",
};

export const api = {
  // Entries
  getEntries: (params?: EntriesParams): Entry[] => {
    const data = readData();
    return filterEntries(data.entries, params);
  },
  getEntry: (id: string): Entry | undefined => {
    const data = readData();
    return data.entries.find((e) => e.id === id);
  },
  createEntry: (body: Partial<Entry>): Entry => {
    const data = readData();
    const now = new Date().toISOString();
    const entry: Entry = {
      id: crypto.randomUUID(),
      expected_output: body.expected_output || "",
      work_assignment: body.work_assignment || "",
      date: body.date || new Date().toISOString().split("T")[0],
      accomplishments: body.accomplishments || "",
      duration_days: body.duration_days ?? 1,
      status: body.status || "draft",
      ai_generated: body.ai_generated ?? 0,
      created_at: now,
      updated_at: now,
    };
    data.entries.push(entry);
    writeData(data);
    return entry;
  },
  updateEntry: (id: string, body: Partial<Entry>): Entry => {
    const data = readData();
    const idx = data.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error("Entry not found");
    data.entries[idx] = { ...data.entries[idx], ...body, id, updated_at: new Date().toISOString() };
    writeData(data);
    return data.entries[idx];
  },
  deleteEntry: (id: string): void => {
    const data = readData();
    const idx = data.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error("Entry not found");
    data.entries.splice(idx, 1);
    writeData(data);
  },
  updateEntryStatus: (id: string, status: Entry["status"]): Entry => {
    const data = readData();
    const idx = data.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error("Entry not found");
    data.entries[idx].status = status;
    data.entries[idx].updated_at = new Date().toISOString();
    writeData(data);
    return data.entries[idx];
  },

    /**
   * Write ERP pass-slip data into entries, one per day.
   * Existing entries on a date keep their accomplishments and expected output;
   * only the work assignment is replaced. Everything touched becomes a draft.
   */
  upsertErpEntries: (
    incoming: Array<{ date: string; work_assignment: string }>,
  ): { created: number; updated: number } => {
    const data = readData();
    const now = new Date().toISOString();
    let created = 0;
    let updated = 0;

    for (const item of incoming) {
      const existing = data.entries.find((e) => e.date === item.date);
      if (existing) {
        existing.work_assignment = item.work_assignment;
        existing.status = existing.status === "planned" && isUnfilled(existing) ? "planned" : "draft";
        existing.updated_at = now;
        updated++;
      } else {
        data.entries.push({
          id: crypto.randomUUID(),
          expected_output: "",
          work_assignment: item.work_assignment,
          date: item.date,
          accomplishments: "",
          duration_days: 1,
          status: "draft",
          ai_generated: 0,
          created_at: now,
          updated_at: now,
        });
        created++;
      }
    }

    writeData(data);
    return { created, updated };
  },

  /** What pasted notes would do to a day. */
  getDayState: (date: string): "new" | "fill" | "written" => {
    const { entries } = readData();
    if (!entries.some((e) => e.date === date)) return "new";
    return findFillable(entries, date) ? "fill" : "written";
  },

  // Notes waiting for review
  getReviewNotes: (): ReviewNote[] => {
    const notes = readData().review_notes ?? [];
    // Undated first: they need attention before they can be approved
    return [...notes].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  },
  addReviewNotes: (drafts: NoteDraft[]): void => {
    const data = readData();
    data.review_notes = [...(data.review_notes ?? []), ...drafts.map((d) => ({ ...d, id: crypto.randomUUID() }))];
    writeData(data);
  },
  updateReviewNote: (id: string, change: Partial<NoteDraft>): void => {
    const data = readData();
    data.review_notes = data.review_notes?.map((n) => (n.id === id ? { ...n, ...change, id } : n));
    writeData(data);
  },
  discardReviewNotes: (ids: string[]): void => {
    const data = readData();
    data.review_notes = data.review_notes?.filter((n) => !ids.includes(n.id));
    writeData(data);
  },
  /**
   * Turn approved notes into entries. Notes sharing an approved date go together, since only the
   * first could fill that day. Notes that can't be added stay in the list, so no text is lost.
   */
  approveReviewNotes: (ids: string[]): { created: number; updated: number; kept: number } => {
    const data = readData();
    const notes = data.review_notes ?? [];
    const dates = new Set(notes.filter((n) => ids.includes(n.id) && n.date).map((n) => n.date));
    const approved = notes.filter((n) => dates.has(n.date));
    const { created, updated, skipped } = applyDrafts(data, approved);
    data.review_notes = notes.filter((n) => !dates.has(n.date) || skipped.has(n.date!));
    writeData(data);
    return { created, updated, kept: skipped.size };
  },

  // Leave
  getLeaveDates: (): string[] => [...readData().leave_dates].sort(),
  addLeaveDate: (date: string): void => {
    const data = readData();
    if (!data.leave_dates.includes(date)) data.leave_dates.push(date);
    data.wellness_dates = data.wellness_dates.filter((d) => d !== date);
    writeData(data);
  },
  removeLeaveDate: (date: string): void => {
    const data = readData();
    data.leave_dates = data.leave_dates.filter((d) => d !== date);
    writeData(data);
  },

  // Wellness leave
  getWellnessDates: (): string[] => [...readData().wellness_dates].sort(),
  addWellnessDate: (date: string): void => {
    const data = readData();
    if (!data.wellness_dates.includes(date)) data.wellness_dates.push(date);
    data.leave_dates = data.leave_dates.filter((d) => d !== date);
    writeData(data);
  },
  removeWellnessDate: (date: string): void => {
    const data = readData();
    data.wellness_dates = data.wellness_dates.filter((d) => d !== date);
    writeData(data);
  },
  getWellnessLimit: (): number => readData().wellness_leave_limit,
  setWellnessLimit: (limit: number): void => {
    if (!isWellnessLimit(limit)) throw new Error("Enter a whole number, 0 or higher.");
    const data = readData();
    data.wellness_leave_limit = limit;
    writeData(data);
  },

  // Holidays
  getHolidays: (): Record<string, string> => readData().holidays,
  addHoliday: (date: string, name = "Holiday"): void => {
    const data = readData();
    data.holidays[date] = name;
    writeData(data);
  },
  removeHoliday: (date: string): void => {
    const data = readData();
    delete data.holidays[date];
    writeData(data);
  },

  // Profile
  getProfile: (): Profile => {
    const data = readData();
    return {
      id: 1,
      name: data.profile.name,
      position: data.profile.position,
      division: data.profile.division,
      approver_name: data.profile.approver_name,
      approver_title: data.profile.approver_title,
      created_at: "",
      erp_username: data.profile.erp_username ?? "",
    };
  },
  updateProfile: (body: Partial<Profile>): Profile => {
    const data = readData();
    if (body.name !== undefined) data.profile.name = body.name;
    if (body.position !== undefined) data.profile.position = body.position;
    if (body.division !== undefined) data.profile.division = body.division;
    if (body.approver_name !== undefined) data.profile.approver_name = body.approver_name;
    if (body.approver_title !== undefined) data.profile.approver_title = body.approver_title;
    if (body.erp_username !== undefined) data.profile.erp_username = body.erp_username;
    writeData(data);
    return api.getProfile();
  },

  // AI
  getAiSettings: () => {
    const { gemini_api_key, openrouter_api_key, openrouter_model } = readData().profile;
    const provider: AIProvider | null = openrouter_api_key ? "OpenRouter" : gemini_api_key ? "Gemini" : null;
    return {
      provider,
      hasGeminiKey: !!gemini_api_key,
      hasOpenRouterKey: !!openrouter_api_key,
      openRouterModel: openrouter_model || DEFAULT_OPENROUTER_MODEL,
    };
  },
  setApiKey: (provider: AIProvider, key: string | null): void => {
    const data = readData();
    data.profile[provider === "OpenRouter" ? "openrouter_api_key" : "gemini_api_key"] = key || null;
    writeData(data);
  },
  setOpenRouterModel: (model: string): void => {
    const data = readData();
    data.profile.openrouter_model = model;
    writeData(data);
  },

  // Context documents
  getContextDocs: (): ContextDoc[] => {
    const data = readData();
    return data.context_documents
      .map((d) => ({ id: d.id, title: d.title, type: d.type, created_at: d.created_at }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  uploadContextDoc: (metadata: { title: string; content: string; type: string }): ContextDoc => {
    const data = readData();
    const doc = {
      id: crypto.randomUUID(),
      title: metadata.title,
      content: metadata.content,
      type: metadata.type,
      created_at: new Date().toISOString(),
    };
    data.context_documents.push(doc);
    writeData(data);
    return { id: doc.id, title: doc.title, type: doc.type, created_at: doc.created_at };
  },
  deleteContextDoc: (id: string): void => {
    const data = readData();
    const idx = data.context_documents.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error("Document not found");
    data.context_documents.splice(idx, 1);
    writeData(data);
  },

  // Backup, restore and recovery
  getRawData: (): AppData => readData(),
  getStoredText: (): string => localStorage.getItem(STORAGE_KEY) ?? JSON.stringify(createEmptyData()),
  getPreviousText: (): string | null => localStorage.getItem(PREVIOUS_KEY),
  /** Replace everything, keeping a copy of the current data first. Changes nothing if that copy fails. */
  restoreData: (data: AppData): void => {
    const current = localStorage.getItem(STORAGE_KEY);
    try {
      if (current !== null) localStorage.setItem(PREVIOUS_KEY, current);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      throw new Error("Not enough browser storage to restore safely. Your current data is unchanged.");
    }
  },
  /** Unreadable data that was set aside, oldest first. */
  getDamaged: (): string[] => {
    readData(); // sets damaged data aside if nothing has read it yet
    const copies: string[] = [];
    for (let n = 1, raw; (raw = localStorage.getItem(damagedKey(n))) !== null; n++) copies.push(raw);
    return copies;
  },
  clearDamaged: (): void => {
    for (let n = 1; localStorage.getItem(damagedKey(n)) !== null; n++) localStorage.removeItem(damagedKey(n));
  },
};
