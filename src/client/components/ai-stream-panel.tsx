import { Square, Check, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AIStreamPanelProps {
  text: string;
  isStreaming: boolean;
  error: string | null;
  onStop: () => void;
  onAccept: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  children?: React.ReactNode;
}

export function AIStreamPanel({
  text,
  isStreaming,
  error,
  onStop,
  onAccept,
  onRetry,
  onDiscard,
  children,
}: AIStreamPanelProps) {
  const hasText = text.length > 0;
  const isDone = !isStreaming && hasText;

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
      {children ?? (
        <div className="text-sm whitespace-pre-wrap min-h-[2rem]">
          {isStreaming && !hasText && (
            <span className="text-muted-foreground animate-pulse">Generating...</span>
          )}
          {text}
        </div>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-1.5">
        {isStreaming && (
          <Button type="button" variant="destructive" size="xs" onClick={onStop}>
            <Square />
            Stop
          </Button>
        )}
        {isDone && (
          <>
            <Button type="button" size="xs" onClick={onAccept}>
              <Check />
              Accept
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={onRetry}>
              <RotateCcw />
              Retry
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" size="xs" onClick={onDiscard}>
          <X />
          Discard
        </Button>
      </div>
    </div>
  );
}
