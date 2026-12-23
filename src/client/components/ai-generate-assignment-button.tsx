import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAIStream } from "@/hooks/use-ai-stream";
import { AIStreamPanel } from "@/components/ai-stream-panel";

interface AIGenerateAssignmentButtonProps {
  onAccept: (text: string) => void;
}

export function AIGenerateAssignmentButton({ onAccept }: AIGenerateAssignmentButtonProps) {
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

  return (
    <AIStreamPanel
      text={text}
      isStreaming={isStreaming}
      error={error}
      onStop={stop}
      onAccept={() => { onAccept(text); reset(); }}
      onRetry={() => { reset(); stream("generate-assignment", ""); }}
      onDiscard={reset}
    />
  );
}
