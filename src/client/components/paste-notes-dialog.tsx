import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { streamAI } from "@/lib/ai";
import { api, type ReviewNote } from "@/lib/api";
import { buildNotesPrompt, NOTES_SYSTEM_PROMPT, parseNotesReply, type NoteDraft } from "@/lib/paste-notes";

export type NotesView = "paste" | "review";

interface DayInfo {
  text: string;
  warn: boolean;
  canApprove: boolean;
}

/** What approving a note will do, plus anything unusual about the day. */
function describeDay(date: string | null, shared: boolean): DayInfo {
  if (!date) return { text: "No clear date in your notes. Choose one to approve this.", warn: true, canApprove: false };
  const state = api.getDayState(date);
  if (state === "written")
    return { text: "This day is already written. Choose another date or discard this.", warn: true, canApprove: false };

  const flags: string[] = [];
  const holiday = api.getHolidays()[date];
  if (holiday) flags.push(`Holiday: ${holiday}`);
  if (api.getLeaveDates().includes(date) || api.getWellnessDates().includes(date)) flags.push("Marked as leave");
  if (shared) flags.push("Will be combined with the other note for this date");
  const action = state === "new" ? "New entry" : "Fills the blank fields of the existing entry";
  return { text: [action, ...flags].join(". "), warn: flags.length > 0, canApprove: true };
}

const hasText = (n: NoteDraft) => n.work_assignment.trim() !== "" || n.accomplishments.trim() !== "";

export function PasteNotesDialog({
  view,
  onViewChange,
  onChanged,
  today,
}: {
  /** null when closed */
  view: NotesView | null;
  onViewChange: (view: NotesView | null) => void;
  /** Entries or the review list changed. */
  onChanged: () => void;
  today: string;
}) {
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<ReviewNote[]>(() => api.getReviewNotes());
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Keep showing the same screen while the panel slides closed
  const lastView = useRef<NotesView>("paste");
  if (view) lastView.current = view;
  const reviewing = lastView.current === "review";

  useEffect(() => {
    setError(null);
    if (view === "review") setRows(api.getReviewNotes());
    // Closing the panel stops a request in progress; the pasted text stays.
    if (view === null) abortRef.current?.abort();
  }, [view]);

  // Looked up only when a date changes, not on every keystroke
  const dates = rows.map((r) => r.date ?? "").join();
  const days = useMemo(
    () => dates.split(",").map((d, _, all) => describeDay(d || null, all.filter((x) => x === d).length > 1)),
    // `view` refreshes this after entries were edited while the panel was closed
    [dates, view]
  );
  const ready = rows.filter((r, i) => days[i]?.canApprove && hasText(r));

  /** Run a change to the stored list, showing the reason if it can't be saved. */
  const attempt = (change: () => void) => {
    try {
      setError(null);
      change();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the change");
    }
  };

  const readNotes = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setReading(true);
    setError(null);
    try {
      let reply = "";
      for await (const chunk of streamAI({
        system: NOTES_SYSTEM_PROMPT,
        prompt: buildNotesPrompt(notes, today),
        signal: controller.signal,
        temperature: 0,
      }))
        reply += chunk;
      if (controller.signal.aborted) return;
      api.addReviewNotes(parseNotesReply(reply, notes, today));
      setNotes("");
      onChanged();
      onViewChange("review");
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Couldn't read the notes");
    } finally {
      if (abortRef.current === controller) setReading(false);
    }
  };

  const updateRow = (id: string, change: Partial<NoteDraft>) =>
    attempt(() => {
      api.updateReviewNote(id, change);
      setRows((current) => current.map((r) => (r.id === id ? { ...r, ...change } : r)));
    });

  const reload = () => {
    const left = api.getReviewNotes();
    setRows(left);
    onChanged();
    if (left.length === 0) onViewChange(null);
  };

  const approve = (ids: string[]) =>
    attempt(() => {
      const { created, updated, kept } = api.approveReviewNotes(ids);
      const done = [created && `${created} added`, updated && `${updated} filled in`].filter(Boolean).join(", ");
      if (done) toast.success(`${done} on your calendar`);
      if (kept) toast.warning(`${kept} still for review: nothing blank to fill on that day`);
      reload();
    });

  const discard = (ids: string[], question: string) => {
    if (!window.confirm(question)) return;
    attempt(() => {
      api.discardReviewNotes(ids);
      reload();
    });
  };

  const { provider } = api.getAiSettings();

  return (
    <Sheet open={view !== null} onOpenChange={(open) => { if (!open) onViewChange(null); }}>
      <SheetContent side="right" className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{reviewing ? `For review (${rows.length})` : "Paste notes"}</SheetTitle>
          <SheetDescription>
            {reviewing
              ? "Not on your calendar yet. Check each day, then approve it. You can close this and come back later."
              : "Paste a git log, chat notes or a rough list. AI sorts it into days for you to review. Nothing goes on your calendar until you approve it."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {!reviewing ? (
            <div className="space-y-1.5">
              <Label htmlFor="paste-notes">Your notes</Label>
              <Textarea
                id="paste-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={16}
                className="max-h-[60vh]"
                placeholder={"Dec 16: fixed login bug, reviewed PR\nDec 17: wrote API docs"}
                disabled={reading}
              />
              <p className="text-xs text-muted-foreground">
                {provider
                  ? `This text is sent to ${provider} using your API key. Remove anything confidential first.`
                  : "Add an OpenRouter or Gemini key in Settings to use this."}
              </p>
            </div>
          ) : (
            rows.map((row, i) => (
              <fieldset key={row.id} className="space-y-2 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    type="date"
                    aria-label="Date"
                    value={row.date ?? ""}
                    onChange={(e) => updateRow(row.id, { date: e.target.value || null })}
                    className="w-40"
                  />
                  <span
                    className={`flex-1 text-xs ${days[i]?.warn ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
                  >
                    {days[i]?.text}
                  </span>
                </div>
                <Input
                  aria-label="Work assignment"
                  value={row.work_assignment}
                  onChange={(e) => updateRow(row.id, { work_assignment: e.target.value })}
                />
                <Textarea
                  aria-label="Accomplishments"
                  value={row.accomplishments}
                  onChange={(e) => updateRow(row.id, { accomplishments: e.target.value })}
                  rows={3}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => discard([row.id], "Discard this note?")}>
                    <Trash2 className="size-3.5" />
                    Discard
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!days[i]?.canApprove || !hasText(row)}
                    onClick={() => approve([row.id])}
                  >
                    <Check className="size-3.5" />
                    Approve
                  </Button>
                </div>
              </fieldset>
            ))
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <SheetFooter>
          {reviewing ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  discard(rows.map((r) => r.id), `Discard all ${rows.length} notes for review? This can't be undone.`)
                }
              >
                Discard all
              </Button>
              <Button className="flex-1" disabled={ready.length === 0} onClick={() => approve(ready.map((r) => r.id))}>
                Approve {ready.length} of {rows.length} and add to calendar
              </Button>
            </div>
          ) : (
            <Button onClick={readNotes} disabled={reading || !notes.trim()}>
              {reading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {reading ? "Reading notes..." : error ? "Retry" : "Sort for review"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
