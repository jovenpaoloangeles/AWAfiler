import { useEffect, useRef, useState } from "react";
import { GoogleGenAI } from "@google/genai";
import { Loader2, Sparkles } from "lucide-react";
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
import { api, GEMINI_MODEL } from "@/lib/api";
import { buildNotesPrompt, NOTES_SYSTEM_PROMPT, parseNotesReply, type NoteDraft } from "@/lib/paste-notes";

type Row = NoteDraft & { include: boolean };

/** What saving a row will do, plus anything unusual about the day. */
function describeDay(date: string | null): { text: string; warn: boolean } {
  if (!date) return { text: "No clear date in your notes. Choose one, or leave this out.", warn: true };
  const parts = {
    new: "New entry",
    fill: "Fills the blank fields of the existing entry",
    written: "Already written, so this will be skipped",
  };
  const state = api.getDayState(date);
  const notes: string[] = [parts[state]];
  const holiday = api.getHolidays()[date];
  if (holiday) notes.push(`Holiday: ${holiday}`);
  if (api.getLeaveDates().includes(date) || api.getWellnessDates().includes(date)) notes.push("Marked as leave");
  return { text: notes.join(". "), warn: state === "written" || notes.length > 1 };
}

export function PasteNotesDialog({
  open,
  onOpenChange,
  onSaved,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  today: string;
}) {
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Closing the panel stops a request in progress; the pasted text stays.
  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);

  const readNotes = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setReading(true);
    setError(null);
    try {
      const apiKey = api.getRawData().profile.gemini_api_key;
      if (!apiKey) throw new Error("Gemini API key is not configured. Set it in Settings.");
      const response = await new GoogleGenAI({ apiKey }).models.generateContent({
        model: GEMINI_MODEL,
        contents: buildNotesPrompt(notes, today),
        config: {
          systemInstruction: NOTES_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          temperature: 0,
          abortSignal: controller.signal,
        },
      });
      if (controller.signal.aborted) return;
      const drafts = parseNotesReply(response.text ?? "", notes, today);
      setRows(drafts.map((d) => ({ ...d, include: true })));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Couldn't read the notes");
    } finally {
      if (abortRef.current === controller) setReading(false);
    }
  };

  const updateRow = (index: number, change: Partial<Row>) =>
    setRows((current) => current?.map((r, i) => (i === index ? { ...r, ...change } : r)) ?? null);

  const included = rows?.filter((r) => r.include) ?? [];
  const undated = included.filter((r) => !r.date).length;

  const save = () => {
    try {
      const { created, updated, skipped } = api.applyNotes(included);
      toast.success(
        `${created} created, ${updated} filled in${skipped ? `, ${skipped} skipped (already written)` : ""}`
      );
      setNotes("");
      setRows(null);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entries");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Paste notes</SheetTitle>
          <SheetDescription>
            {rows
              ? "Check each day before saving. Text you've already written is never replaced."
              : "Paste a git log, chat notes or a rough list. Gemini sorts it into days for you to review."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
          {!rows ? (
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
                This text is sent to Google Gemini using your API key. Remove anything confidential first.
              </p>
            </div>
          ) : (
            rows.map((row, i) => {
              const day = describeDay(row.date);
              return (
                <fieldset
                  key={i}
                  className={`space-y-2 rounded-md border border-border p-3 ${row.include ? "" : "opacity-60"}`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={row.include}
                        onChange={(e) => updateRow(i, { include: e.target.checked })}
                      />
                      Include
                    </label>
                    <Input
                      type="date"
                      aria-label="Date"
                      value={row.date ?? ""}
                      onChange={(e) => updateRow(i, { date: e.target.value || null })}
                      className="w-40"
                    />
                    <span
                      className={`text-xs ${day.warn ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
                    >
                      {day.text}
                    </span>
                  </div>
                  <Input
                    aria-label="Work assignment"
                    value={row.work_assignment}
                    onChange={(e) => updateRow(i, { work_assignment: e.target.value })}
                  />
                  <Textarea
                    aria-label="Accomplishments"
                    value={row.accomplishments}
                    onChange={(e) => updateRow(i, { accomplishments: e.target.value })}
                    rows={3}
                  />
                </fieldset>
              );
            })
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <SheetFooter>
          {rows ? (
            <>
              {undated > 0 && (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  {undated === 1 ? "1 included day needs" : `${undated} included days need`} a date.
                </p>
              )}
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => { setRows(null); setError(null); }}>
                  Back to notes
                </Button>
                <Button className="flex-1" onClick={save} disabled={included.length === 0 || undated > 0}>
                  Save {included.length} {included.length === 1 ? "day" : "days"}
                </Button>
              </div>
            </>
          ) : (
            <Button onClick={readNotes} disabled={reading || !notes.trim()}>
              {reading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {reading ? "Reading notes..." : error ? "Retry" : "Sort into days"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
