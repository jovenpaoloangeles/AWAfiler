import { api, parseBackup } from "@/lib/api";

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
