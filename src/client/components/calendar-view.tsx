import { useState, useMemo, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ClipboardPaste,
  Loader2,
  RefreshCw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useEntries } from "@/hooks/use-entries";
import { api, type Entry } from "@/lib/api";
import { wellnessUsed, wellnessWarnings } from "@/lib/leave";
import { EntryForm } from "@/components/entry-form";
import { PasteNotesDialog, type NotesView } from "@/components/paste-notes-dialog";
import { PeriodStrip } from "@/components/period-strip";
import { nextBlank, type Period } from "@/lib/period";
import { ErpSyncDialog } from "@/components/erp-sync-dialog";

const ERP_ENABLED = import.meta.env.VITE_ERP_ENABLED === "true";

const DAYS_OF_WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatDateStr(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

type DayBorder = "none" | "planned" | "draft" | "finalized" | "mixed";

// Planned uses a dashed bar drawn by ::before, so the cell's other borders stay solid.
function getDayBorderClass(border: DayBorder): string {
  switch (border) {
    case "planned":
      return "before:absolute before:inset-y-0 before:left-0 before:border-l-2 before:border-dashed before:border-amber-500";
    case "draft":
    case "mixed":
      return "border-l-2 border-l-blue-500";
    case "finalized":
      return "border-l-2 border-l-green-500";
    default:
      return "";
  }
}

const LEAVE_CELL_CLASS =
  "border-l-2 border-l-purple-500 bg-[repeating-linear-gradient(135deg,var(--color-purple-50)_0_6px,var(--color-purple-100)_6px_12px)] dark:bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_oklab,var(--color-purple-900)_30%,transparent)_6px_12px)]";

const WELLNESS_CELL_CLASS =
  "border-l-2 border-l-teal-500 bg-[repeating-linear-gradient(135deg,var(--color-teal-50)_0_6px,var(--color-teal-100)_6px_12px)] dark:bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_oklab,var(--color-teal-900)_30%,transparent)_6px_12px)]";

const HOLIDAY_CELL_CLASS = "border-l-2 border-l-rose-500 bg-rose-50/60 dark:bg-rose-900/15";

const CHIP_CLASS: Record<Entry["status"], string> = {
  planned:
    "border border-dashed border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  draft: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  finalized: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
};

export function getDayBorder(entries: Entry[]): DayBorder {
  if (entries.length === 0) return "none";
  const statuses = new Set(entries.map((e) => e.status));
  if (statuses.size > 1) return "mixed";
  return entries[0].status;
}

/** "2026-12-23" → "Dec 23" for toasts. */
function shortDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function Swatch({ className }: { className: string }) {
  return <span className={`inline-block size-2 rounded-sm ${className}`} />;
}

/** The 6-week (42-day) grid for a month, padded with days from the adjacent months. */
export function buildCalendarCells(year: number, month: number) {
  const daysInMonth = getDaysInMonth(year, month);
  const firstDayOfWeek = getFirstDayOfWeek(year, month);
  const cells: { day: number; dateStr: string; isCurrentMonth: boolean }[] = [];

  // Previous month padding
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear = month === 0 ? year - 1 : year;
  const prevDaysInMonth = getDaysInMonth(prevYear, prevMonth);
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const day = prevDaysInMonth - i;
    cells.push({
      day,
      dateStr: formatDateStr(prevYear, prevMonth, day),
      isCurrentMonth: false,
    });
  }

  // Current month days
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      day,
      dateStr: formatDateStr(year, month, day),
      isCurrentMonth: true,
    });
  }

  // Next month padding to fill 6 rows (42 cells)
  const remaining = 42 - cells.length;
  const nextMonth = month === 11 ? 0 : month + 1;
  const nextYear = month === 11 ? year + 1 : year;
  for (let day = 1; day <= remaining; day++) {
    cells.push({
      day,
      dateStr: formatDateStr(nextYear, nextMonth, day),
      isCurrentMonth: false,
    });
  }

  return cells;
}

export function CalendarView() {
  const today = new Date();
  const todayStr = formatDateStr(today.getFullYear(), today.getMonth(), today.getDate());
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [notesView, setNotesView] = useState<NotesView | null>(null);
  const reviewCount = api.getReviewNotes().length;
  const [syncOpen, setSyncOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);
  const [defaultDate, setDefaultDate] = useState<string | null>(null);
  // Set while "Fill next" is walking through a period
  const [fillPeriod, setFillPeriod] = useState<Period | null>(null);

  const calendarCells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);
  // Load the whole visible grid, not just the month: padding days are clickable too.
  const { entries, loading, refetch } = useEntries({
    start: calendarCells[0].dateStr,
    end: calendarCells[calendarCells.length - 1].dateStr,
  });
  const [leaveDates, setLeaveDates] = useState(() => new Set(api.getLeaveDates()));
  const [wellnessDates, setWellnessDates] = useState(() => api.getWellnessDates());
  const reloadLeave = useCallback(() => {
    setLeaveDates(new Set(api.getLeaveDates()));
    setWellnessDates(api.getWellnessDates());
  }, []);
  const wellnessLimit = api.getWellnessLimit();
  const wellnessCount = wellnessUsed(wellnessDates, viewYear);

  const planAwa = useCallback(
    (dateStr: string) => {
      api.createEntry({ date: dateStr, status: "planned" });
      refetch();
      toast.success(`Planned AWA on ${shortDate(dateStr)}`);
    },
    [refetch]
  );

  const markLeave = useCallback(
    (dateStr: string) => {
      api.addLeaveDate(dateStr);
      reloadLeave();
      toast.success(`Leave marked on ${shortDate(dateStr)}`);
    },
    [reloadLeave]
  );

  const markWellness = useCallback(
    (dateStr: string) => {
      api.addWellnessDate(dateStr);
      reloadLeave();
      toast.success(`Wellness leave marked on ${shortDate(dateStr)}`);
      wellnessWarnings(
        api.getWellnessDates(),
        api.getHolidays(),
        api.getWellnessLimit(),
        dateStr
      ).forEach((message) => toast.warning(message));
    },
    [reloadLeave]
  );

  const removeLeave = useCallback(
    (dateStr: string) => {
      api.removeLeaveDate(dateStr);
      api.removeWellnessDate(dateStr);
      reloadLeave();
      toast.success(`Leave removed on ${shortDate(dateStr)}`);
    },
    [reloadLeave]
  );

  const [holidays, setHolidays] = useState(() => api.getHolidays());
  const reloadHolidays = useCallback(() => setHolidays(api.getHolidays()), []);

  const markHoliday = useCallback(
    (dateStr: string) => {
      api.addHoliday(dateStr);
      reloadHolidays();
      toast.success(`Holiday marked on ${shortDate(dateStr)}`);
    },
    [reloadHolidays]
  );

  const removeHoliday = useCallback(
    (dateStr: string) => {
      api.removeHoliday(dateStr);
      reloadHolidays();
      toast.success(`Holiday removed on ${shortDate(dateStr)}`);
    },
    [reloadHolidays]
  );

  const leaveToPlanned = useCallback(
    (dateStr: string) => {
      api.removeLeaveDate(dateStr);
      api.removeWellnessDate(dateStr);
      reloadLeave();
      planAwa(dateStr);
    },
    [reloadLeave, planAwa]
  );


  // Group entries by date
  const entriesByDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of entries) {
      const list = map.get(entry.date) || [];
      list.push(entry);
      map.set(entry.date, list);
    }
    return map;
  }, [entries]);

  const goToPrevMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 0) {
        setViewYear((y) => y - 1);
        return 11;
      }
      return m - 1;
    });
  }, []);

  const goToNextMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 11) {
        setViewYear((y) => y + 1);
        return 0;
      }
      return m + 1;
    });
  }, []);

  const goToToday = useCallback(() => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  }, []);

  // Days with entries open the form; empty and leave days open the quick menu instead.
  const openFirstEntry = useCallback((entry: Entry) => {
    setSelectedEntry(entry);
    setDefaultDate(null);
    setFormOpen(true);
  }, []);

  const openNewEntry = useCallback((dateStr: string) => {
    setSelectedEntry(null);
    setDefaultDate(dateStr);
    setFormOpen(true);
  }, []);

  const handleNewEntry = useCallback(() => {
    const now = new Date();
    setSelectedEntry(null);
    setDefaultDate(formatDateStr(now.getFullYear(), now.getMonth(), now.getDate()));
    setFormOpen(true);
  }, []);

  const handleFormClose = useCallback(() => {
    setFormOpen(false);
    setSelectedEntry(null);
    setDefaultDate(null);
    setFillPeriod(null);
    refetch();
  }, [refetch]);

  const startFill = useCallback(
    (period: Period, first: Entry) => {
      setFillPeriod(period);
      openFirstEntry(first);
    },
    [openFirstEntry]
  );

  const handleSaved = useCallback(() => {
    // Read storage again: the entry just saved may still be blank, so move past it.
    const next =
      fillPeriod && selectedEntry
        ? nextBlank(api.getEntries(fillPeriod), fillPeriod, todayStr, selectedEntry)
        : null;
    if (next) {
      setSelectedEntry(next);
      refetch();
      return;
    }
    if (fillPeriod) toast.success(`That was the last day to fill in ${fillPeriod.label}`);
    handleFormClose();
  }, [fillPeriod, selectedEntry, todayStr, refetch, handleFormClose]);


  const isToday = (dateStr: string) => dateStr === todayStr;

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h1>
            <Button
              variant="outline"
              size="sm"
              onClick={goToPrevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={goToNextMonth}
              aria-label="Next month"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={goToToday}>
              Today
            </Button>
          </div>
          <div className="flex items-center gap-3">
            {/* Legend */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-blue-500" />
                Draft
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-green-500" />
                Finalized
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-amber-500" />
                Planned AWA
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-purple-500" />
                Leave
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-teal-500" />
                Wellness leave
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-1 rounded-full bg-rose-500" />
                Holiday
              </div>
            </div>
            
            {ERP_ENABLED && (
              <Button variant="outline" size="sm" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="size-4" />
                Sync ERP
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setNotesView("paste")}>
              <ClipboardPaste className="size-4" />
              Paste notes
            </Button>
            <Button size="sm" onClick={handleNewEntry}>
              <Plus className="size-4" />
              New Entry
            </Button>

          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border px-6 py-2 text-sm">
          <PeriodStrip
            entries={entries}
            year={viewYear}
            month={viewMonth}
            today={todayStr}
            onFill={startFill}
          />
          {reviewCount > 0 && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => setNotesView("review")}
              className="border-amber-500/60 text-amber-800 dark:text-amber-300"
            >
              <ClipboardPaste />
              For review ({reviewCount})
            </Button>
          )}
          <span
            className={`ml-auto ${
              wellnessCount > wellnessLimit ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"
            }`}
          >
            Wellness leave: {wellnessCount} of {wellnessLimit} used in {viewYear}
          </span>
        </div>

        {/* Calendar Grid */}
        <div className="flex-1 overflow-auto p-6">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-muted-foreground">Loading entries...</span>
            </div>
          ) : (
            <Card>
              <CardContent className="p-0">
                {/* Day headers */}
                <div className="grid grid-cols-7 border-b border-border">
                  {DAYS_OF_WEEK.map((day) => (
                    <div
                      key={day}
                      className="px-2 py-2 text-center text-xs font-medium text-muted-foreground"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                {/* Day cells */}
                <div className="grid auto-rows-fr grid-cols-7">
                  {calendarCells.map((cell, idx) => {
                    const dayEntries = entriesByDate.get(cell.dateStr) || [];
                    const isWellness = wellnessDates.includes(cell.dateStr);
                    const isLeave = isWellness || leaveDates.has(cell.dateStr);
                    const holiday = holidays[cell.dateStr];
                    const isTodayCell = isToday(cell.dateStr);
                    const cellClass = `
                          group relative flex min-h-[100px] flex-col border-b border-r border-border p-1
                          ${!cell.isCurrentMonth ? "bg-muted/30" : ""}
                          ${isWellness ? WELLNESS_CELL_CLASS : isLeave ? LEAVE_CELL_CLASS : holiday ? HOLIDAY_CELL_CLASS : getDayBorderClass(getDayBorder(dayEntries))}
                          cursor-pointer text-left transition-colors hover:bg-muted/50
                        `;

                    const inner = (
                      <>
                        <div
                          className={`
                            flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium
                            ${isTodayCell ? "bg-primary text-primary-foreground" : ""}
                            ${!cell.isCurrentMonth ? "text-muted-foreground/50" : "text-foreground"}
                          `}
                        >
                          {cell.day}
                        </div>

                        {/* Entry summaries */}
                        <div className="mt-0.5 min-h-0 flex-1 space-y-0.5 overflow-hidden">
                          {holiday && (
                            <div
                              title={holiday}
                              className="truncate rounded bg-rose-100 px-1 py-0.5 text-[11px] leading-tight text-rose-800 dark:bg-rose-900/30 dark:text-rose-300"
                            >
                              {holiday}
                            </div>
                          )}
                          {isLeave && (
                            <div
                              className={`truncate rounded px-1 py-0.5 text-[11px] leading-tight ${
                                isWellness
                                  ? "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300"
                                  : "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
                              }`}
                            >
                              {isWellness ? "Wellness leave" : "Leave"}
                            </div>
                          )}
                          {dayEntries.slice(0, 2).map((entry) => (
                            <Tooltip key={entry.id}>
                              <TooltipTrigger>
                                <div
                                  className={`truncate rounded px-1 py-0.5 text-[11px] leading-tight ${CHIP_CLASS[entry.status]} ${
                                    entry.work_assignment ? "" : "italic"
                                  }`}
                                >
                                  {entry.work_assignment ||
                                    (entry.status === "planned" ? "Planned AWA" : "")}
                                </div>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                <div className="text-xs">
                                  <div className="font-medium">
                                    {entry.work_assignment || "Planned AWA"}
                                  </div>
                                  <Badge
                                    variant={
                                      entry.status === "finalized"
                                        ? "default"
                                        : entry.status === "planned"
                                          ? "outline"
                                          : "secondary"
                                    }
                                    className="mt-1"
                                  >
                                    {entry.status}
                                  </Badge>
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          ))}
                          {dayEntries.length > 2 && (
                            <div className="px-1 text-[10px] text-muted-foreground">
                              +{dayEntries.length - 2} more
                            </div>
                          )}
                        </div>
                      </>
                    );

                    if (dayEntries.length > 0) {
                      return (
                        <div
                          key={idx}
                          className={cellClass}
                          onClick={() => openFirstEntry(dayEntries[0])}
                        >
                          {inner}
                        </div>
                      );
                    }

                    return (
                      <DropdownMenu key={idx}>
                        <DropdownMenuTrigger
                          nativeButton={false}
                          render={<div className={cellClass} />}
                        >
                          {inner}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-56">
                          {holiday && (
                            <DropdownMenuItem onClick={() => removeHoliday(cell.dateStr)}>
                              <Swatch className="bg-rose-500" />
                              Remove holiday
                            </DropdownMenuItem>
                          )}
                          {isLeave ? (
                            <>
                              <DropdownMenuItem onClick={() => removeLeave(cell.dateStr)}>
                                <Swatch className={isWellness ? "bg-teal-500" : "bg-purple-500"} />
                                {isWellness ? "Remove wellness leave" : "Remove leave"}
                              </DropdownMenuItem>
                              {isWellness ? (
                                <DropdownMenuItem onClick={() => markLeave(cell.dateStr)}>
                                  <Swatch className="bg-purple-500" />
                                  Change to regular leave
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => markWellness(cell.dateStr)}>
                                  <Swatch className="bg-teal-500" />
                                  Change to wellness leave
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => leaveToPlanned(cell.dateStr)}>
                                <Swatch className="bg-amber-500" />
                                Change to planned AWA
                              </DropdownMenuItem>
                            </>
                          ) : (
                            <>
                              <DropdownMenuItem onClick={() => planAwa(cell.dateStr)}>
                                <Swatch className="bg-amber-500" />
                                Plan AWA
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => markLeave(cell.dateStr)}>
                                <Swatch className="bg-purple-500" />
                                Mark leave
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => markWellness(cell.dateStr)}>
                                <Swatch className="bg-teal-500" />
                                Mark wellness leave
                              </DropdownMenuItem>
                              {!holiday && (
                                <DropdownMenuItem onClick={() => markHoliday(cell.dateStr)}>
                                  <Swatch className="bg-rose-500" />
                                  Mark holiday
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => openNewEntry(cell.dateStr)}>
                                <Swatch className="bg-blue-500" />
                                New entry…
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
        {ERP_ENABLED && <ErpSyncDialog open={syncOpen} onOpenChange={setSyncOpen} />}
        
        <PasteNotesDialog view={notesView} onViewChange={setNotesView} onChanged={refetch} today={todayStr} />

        {/* Entry Form Dialog */}
        <EntryForm
          open={formOpen}
          onClose={handleFormClose}
          onSaved={handleSaved}
          entry={selectedEntry}
          defaultDate={defaultDate}
        />
      </div>
    </TooltipProvider>
  );
}
