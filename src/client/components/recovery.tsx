import { Component, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadBackup, pickAndRestore, saveFile } from "@/lib/backup";

function RecoveryPage() {
  const [message, setMessage] = useState<string | null>(null);
  const previous = api.getPreviousText();

  const restore = async () => {
    try {
      if (await pickAndRestore()) window.location.reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to restore backup");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">AWAfiler couldn't open this screen</h1>
      <p className="text-sm text-muted-foreground">
        Your data is still in this browser. Download a backup first, then reload or restore an earlier
        backup.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={downloadBackup}>Download backup</Button>
        <Button variant="outline" onClick={restore}>
          Restore backup
        </Button>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
        {previous && (
          <Button
            variant="outline"
            onClick={() =>
              saveFile(new Blob([previous], { type: "application/json" }), "awa-filer-before-last-restore.json")
            }
          >
            Download data from before the last restore
          </Button>
        )}
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </main>
  );
}

export class RecoveryBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <RecoveryPage /> : this.props.children;
  }
}

/** Shown when saved data couldn't be read and was set aside. */
export function DamagedDataNotice() {
  const [copies, setCopies] = useState(() => api.getDamaged());
  if (copies.length === 0) return null;

  return (
    <div
      role="alert"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"
    >
      <p className="min-w-60 flex-1">
        Your saved data couldn't be read, so AWAfiler started empty. The original is kept in this
        browser. Download it before doing anything else, or restore a backup.
      </p>
      <Button
        size="sm"
        onClick={() =>
          copies.forEach((text, i) => saveFile(new Blob([text]), `awa-filer-damaged-data-${i + 1}.txt`))
        }
      >
        Download original
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (!window.confirm("Delete the unreadable original from this browser? This can't be undone.")) return;
          api.clearDamaged();
          setCopies([]);
        }}
      >
        Delete it
      </Button>
    </div>
  );
}
