# Period Filing & Wellness Leave Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a half-month report quick to complete and file, and track ASTI's yearly wellness leave.

**Architecture:** Rules live in small pure modules under `src/client/lib/` with bun tests. Components only render and call them. All storage goes through `lib/api.ts`; every new field is optional on read, so `version: 1` stays.

**Tech Stack:** React 19, Base UI, Tailwind 4, jsPDF, `@google/genai`, bun test. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-period-filing-design.md`

## Global Constraints

- Never overwrite text the user wrote. Leave never reaches the PDF or Excel files.
- Wellness limit default 5; streak limit 3; backup reminder 14 days. Warnings never block.
- Verify in a `/tmp` copy with a fresh `bun install`: `bun test src`, `tsc`, `vite build`.
  The 5 type errors known from the 12-15 audit are the baseline; add none.
- One commit per task. No push.

## Review Focus

- Restore when browser storage is nearly full: stop with a message, current data untouched (Task 1).
- Saving a day that is still blank during Fill next: move on, never reopen the same day (Task 4).
- An AI panel left open when Fill next changes the day: it must not carry over (Task 4).
- AI returns a date the notes never mention, or a relative one: treat as no date (Task 8).
- Two review rows given the same date: merge into one entry, lose neither (Task 8).

## Tasks

### Task 1: Data safety
**Files:** `lib/api.ts`, new `lib/backup.ts`, new `components/recovery.tsx`, `main.tsx`, `App.tsx`, `table-view.tsx`, `context-library.tsx`
**Produces:** `parseBackup(text): AppData` (throws), `api.restoreData(data)`, `api.getDamaged(): string[]`, `api.clearDamaged()`, `downloadBackup()`, `pickAndRestore(): Promise<boolean>`
- [x] Tests: `{"version":1}` rejected; unreadable text is moved to `awafiler-data-damaged` and survives a save; a second damaged copy does not replace the first; a restore keeps the old data in `awafiler-data-previous`; a failed safety copy leaves the current data unchanged.
- [x] Implement, add the error boundary, damaged-data notice and two delete confirmations, commit.

### Task 2: Wellness leave
**Files:** `lib/api.ts`, new `lib/leave.ts`, `calendar-view.tsx`, `settings.tsx`
**Produces:** `api.getWellnessDates/addWellnessDate/removeWellnessDate`, `api.getWellnessLimit/setWellnessLimit`, `wellnessUsed(dates, year)`, `wellnessStreak(dates, holidays, date)`, `wellnessWarnings(dates, holidays, limit, date): string[]`
- [x] Tests: old data gives `[]` and 5; a day is only one kind of leave; the count splits at the year; Thu, Fri, Mon, Tue is a streak of 4; a holiday between does not break it; an unmarked workday does; invalid limits are rejected.
- [x] Implement, commit.

### Task 3: Leave-day export warning
**Files:** `lib/api.ts`, `unfilled-warning.tsx`
**Produces:** `getExportWarnings` result gains `leave: string[]`
- [x] Test: entries on regular and wellness leave are both listed. Implement, commit.

### Task 4: Period strip and Fill next
**Files:** new `lib/period.ts`, new `components/period-strip.tsx`, `calendar-view.tsx`, `entry-form.tsx`
**Produces:** `monthHalves(year, month)`, `periodProgress(entries, period, today)`, `nextBlank(entries, period, today, after?)`; `EntryForm` prop `onSaved?`
- [x] Tests: leap February; counts by day; earliest blank first; never a future day; `after` skips the current entry.
- [x] Implement, key the AI buttons by entry, commit.

### Task 5: Continue from last entry
**Files:** `lib/period.ts`, `entry-form.tsx`
**Produces:** `lastAssignment(entries, before): string | null`
- [x] Test: latest earlier non-blank assignment; ignores later dates. Implement, commit.

### Task 6: PDF preview
**Files:** `lib/generate-pdf.ts`, `generate-pdf-dialog.tsx`
**Produces:** `buildPdf(entries, profile, label): Promise<{ blob: Blob; filename: string }>`
- [x] Implement preview with Download and Back, free the preview URL on close, commit.

### Task 7: Backup reminder
**Files:** `lib/backup.ts`, `App.tsx`, `sidebar.tsx`
**Produces:** `backupReminder(entries, lastBackup, now): string | null`
- [x] Tests: no entries, never backed up at 13 and 14 days, last backup at 13 and 14 days. Implement, commit.

### Task 8: Paste notes
**Files:** new `lib/paste-notes.ts`, new `components/paste-notes-dialog.tsx`, `lib/api.ts`, `use-ai-stream.ts`, `calendar-view.tsx`
**Produces:** `parseNotesReply(reply, notes, today): NoteDraft[]`, `mergeByDate(drafts)`, `api.applyNotes(drafts): { created, updated, skipped }`
- [x] Tests: date text must appear in the notes; relative dates and weekday names give no date; a missing year means the most recent; an unreadable reply throws; blanks filled and text kept; same-date rows merged.
- [x] Implement with its own prompt (the existing one encourages inferred work), commit.

### Task 9: Browser check
- [x] Run every flow in light and dark mode with throwaway data and a stubbed Gemini reply.
