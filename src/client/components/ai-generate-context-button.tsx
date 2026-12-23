import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAIStream } from "@/hooks/use-ai-stream";
import { AIStreamPanel } from "@/components/ai-stream-panel";

interface AIGenerateContextButtonProps {
  onAccept: (workAssignment: string, accomplishments: string) => void;
}

function parseGeneratedText(text: string): { workAssignment: string; accomplishments: string } {
  const titleMatch = text.match(/^Title:\s*(.+)/im);
  const descMatch = text.match(/^Description:\s*([\s\S]+)/im);
  return {
    workAssignment: titleMatch ? titleMatch[1].trim() : text.trim(),
    accomplishments: descMatch ? descMatch[1].trim() : "",
  };
}

export function AIGenerateContextButton({ onAccept }: AIGenerateContextButtonProps) {
  const { text, isStreaming, error, stream, stop, reset } = useAIStream();
  const isIdle = !isStreaming && !text && !error;

  if (isIdle) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => stream("generate-assignment", "")}
        className="text-muted-foreground"
      >
        <Sparkles />
        Generate from context
      </Button>
    );
  }

  const parsed = parseGeneratedText(text);

  const handleAccept = () => {
    onAccept(parsed.workAssignment, parsed.accomplishments);
    reset();
  };

  return (
    <AIStreamPanel
      text={text}
      isStreaming={isStreaming}
      error={error}
      onStop={stop}
      onAccept={handleAccept}
      onRetry={() => { reset(); stream("generate-assignment", ""); }}
      onDiscard={reset}
    >
      {isStreaming && !text ? (
        <span className="text-sm text-muted-foreground animate-pulse">Generating...</span>
      ) : text ? (
        <div className="space-y-2 text-sm">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-0.5">Work Assignment</p>
            <p className="whitespace-pre-wrap">{parsed.workAssignment || "—"}</p>
          </div>
          {parsed.accomplishments && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-0.5">Accomplishments</p>
              <p className="whitespace-pre-wrap">{parsed.accomplishments}</p>
            </div>
          )}
        </div>
      ) : null}
    </AIStreamPanel>
  );
}
