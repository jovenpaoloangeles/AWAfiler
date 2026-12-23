import { ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Entry } from "@/lib/api";
import { monthHalves, nextBlank, periodProgress, type Period } from "@/lib/period";

export function PeriodStrip({
  entries,
  year,
  month,
  today,
  onFill,
}: {
  entries: Entry[];
  year: number;
  month: number;
  today: string;
  onFill: (period: Period, first: Entry) => void;
}) {
  return (
    <>
      {monthHalves(year, month).map((period) => {
        const { total, written, upcoming } = periodProgress(entries, period, today);
        const first = nextBlank(entries, period, today);
        return (
          <div key={period.start} className="flex items-center gap-2">
            <span className="font-medium">{period.label}:</span>
            <span className="text-muted-foreground">
              {total === 0
                ? "no AWA days"
                : `${written} of ${total} written${upcoming ? `, ${upcoming} upcoming` : ""}`}
            </span>
            {first && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => onFill(period, first)}
                aria-label={`Fill next blank day in ${period.label}`}
              >
                <ListChecks />
                Fill next
              </Button>
            )}
          </div>
        );
      })}
    </>
  );
}
