# Period Filing & Wellness Leave: Design

Date: 2026-12-23. Status: waiting for approval.

## Why

AWAfiler handles one day at a time well, but the recurring job is filing a half-month report.
These changes make it quicker to complete a period, base AI text on real notes, and track the
5 wellness leave days ASTI allows per year.

"Decided" means the user accepted it. "My call" means the assistant chose it and the user can change it.

## Goals

1. Protect saved data before changing how it is stored.
2. Wellness leave with a yearly limit in Settings.
3. See how complete each period is and fill the blank days in sequence.
4. Turn pasted notes into reviewed entries.
5. Preview the PDF, continue from the last entry, warn about leave days, remind about backups.

## Non-goals

- Choosing the ERP sync period, searching entries, accounts, approvals.
- Tracking balances for vacation, sick or other leave.
- Changing the menu on days that already have an entry (audit finding 9).

## Anti-goals

- Losing, overwriting or silently changing existing data.
- AI inventing work, or guessing a date, when reading pasted notes.
- Leave appearing in the PDF or Excel files.

## 1. Data safety (decided: goes first)

- Restore checks the file's structure before replacing anything. An invalid file changes nothing.
- Before a valid restore, the current data is copied to a second storage key. If that copy cannot
  be written, the restore stops.
- If saved data cannot be read, the original text is moved to its own key before anything is
  saved over it. The app says so and offers it as a download.
- If a screen crashes, a recovery page offers Backup and Restore instead of a blank page.
- Deleting from the table view or context library asks for confirmation.

## 2. Wellness leave

Decided:
- The day menu gains **Mark wellness leave**, separate from **Mark leave**.
- Only wellness leave counts toward the limit. Existing leave days stay regular leave.
- Settings gains **Wellness leave days per year**, default 5.
- The calendar shows "Wellness leave: 2 of 5 used in 2026". Planned days count, and the count
  follows the calendar year.
- Going over the limit, or over 3 days in a row, warns but never blocks.

My calls:
- Regular leave days gain **Change to wellness leave**, and the reverse. A day is one or the other.
- Wellness leave is teal; regular leave stays purple.
- The counter uses the year being viewed. The limit accepts whole numbers from 0 up.
- For "in a row", weekends and holidays neither count nor break the streak. Any other day does.
  This is an assumption, not a confirmed CSC rule.
- Storage: a new `wellness_dates` list and a `wellness_leave_limit` number. Older data and backups
  without them load as an empty list and 5.

## 3. Fill the period

Decided: only days that have an entry (planned AWA included) count.

My calls:
- A strip above the calendar covers both halves of the month being viewed, so last period can be
  finished too: "Dec 1-15: 4 of 4 written" and "Dec 16-31: 5 of 8 written, 2 upcoming".
- "Written" means the accomplishments field is not blank, matching the export warning.
- **Fill next** opens the earliest blank day up to today. Saving opens the next one; Cancel stops.
  Future planned days are shown as upcoming and never opened.

## 4. Paste notes

Decided:
- Accepts any text, including `git log`. It is sent to Gemini with the user's own API key.
- Notes with no clear date are listed for the user to assign, never guessed.
- Only blank fields are filled. Existing text is never overwritten.
- Nothing is saved until the user reviews it.

My calls:
- A **Paste notes** button sits beside New Entry. The review list has one row per date with an
  editable date, assignment and accomplishments, plus a checkbox to leave it out.
- Several notes for one date become one entry. Saved entries are drafts marked as AI-assisted.
- The prompt allows only work found in the notes. "Yesterday" or a weekday name counts as no
  clear date; "Dec 18" uses the most recent Dec 18.
- Days that are already written are shown as skipped. Leave and holiday dates are flagged.
- If the AI reply cannot be read, the pasted text stays in place with a Retry button.

**Update (2026-12-23, requested by the user):** sorted notes are saved in a **For review** list
until approved or discarded. They can be approved one day at a time and survive a reload. They are
stored apart from entries, so the calendar and exports never include them. My calls: notes for the
same date are approved together, and a day that is already written stays in the list.

## 5. Smaller additions

- **PDF preview:** Generate shows the report in the app with **Download** and **Back**. Existing
  warnings still come first. Download saves the same file under the same name.
- **Continue from last entry (decided: assignment only):** a button in the entry form copies the
  work assignment from the latest earlier entry that has one. My call: it shows only while the
  assignment field is blank.
- **Leave-day export warning:** PDF and Excel warn when an entry falls on either kind of leave,
  worded like the holiday warning.
- **Backup reminder (decided: 14 days):** a note beside Backup Data. My calls: someone who has
  never backed up sees it once their oldest entry is 14 days old, and the last-backup date is
  kept per browser, outside the backup file.

## Checks

- Automated tests: old data loading, invalid restore, damaged storage, wellness count across
  years, the 3-day streak across weekends and holidays, period counts, Fill next order, notes
  parsing, never overwriting text, and leave warnings.
- Browser check of every flow in light and dark mode, using throwaway data.
- One real Gemini request needs the user's key, so the user runs it or approves its use.

## Build order

Data safety, wellness leave, leave warning, period strip, continue button, PDF preview, backup
reminder, paste notes. Each is its own commit. Nothing is pushed without being asked.
