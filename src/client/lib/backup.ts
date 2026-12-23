import { api, parseBackup, type Entry } from "@/lib/api";

const LAST_BACKUP_KEY = "awafiler-last-backup";

export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Give the browser time to start the download before freeing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function markBackedUp(): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  } catch {
    // Storage is full: only the reminder date is lost, the backup itself is fine.
  }
}

const REMIND_AFTER_DAYS = 14;

export const getLastBackup = (): string | null => localStorage.getItem(LAST_BACKUP_KEY);

/** A short note when a backup is overdue, or null. */
export function backupReminder(entries: Entry[], lastBackup: string | null, now: Date): string | null {
  if (entries.length === 0) return null;
  const since = lastBackup ?? entries.map((e) => e.created_at).sort()[0];
  const days = Math.floor((now.getTime() - new Date(since).getTime()) / 86_400_000);
  if (!(days >= REMIND_AFTER_DAYS)) return null;
  return lastBackup ? `Last backup: ${days} days ago` : "Never backed up";
}

/** Download the stored text as is, so it works even when the app can't read it. */
export function downloadBackup(): void {
  const date = new Date().toISOString().split("T")[0];
  saveFile(new Blob([api.getStoredText()], { type: "application/json" }), `awa-filer-backup-${date}.json`);
  markBackedUp();
}

/** Ask for a backup file and restore it. Resolves false if the user cancels; throws if the file is bad. */
export function pickAndRestore(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.oncancel = () => resolve(false);
    input.onchange = async () => {
      try {
        const file = input.files?.[0];
        if (!file) return resolve(false);
        const data = parseBackup(await file.text());
        const confirmed = window.confirm(
          "This will replace all your current data (entries, profile, settings, context documents). Are you sure?"
        );
        if (!confirmed) return resolve(false);
        api.restoreData(data);
        markBackedUp(); // the data now matches a file the user has
        resolve(true);
      } catch (err) {
        reject(err);
      }
    };
    input.click();
  });
}
