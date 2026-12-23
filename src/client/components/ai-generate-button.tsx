import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAIStream } from "@/hooks/use-ai-stream";
import { AIStreamPanel } from "@/components/ai-stream-panel";

interface AIGenerateButtonProps {
  workAssignment: string;
  expectedOutput: string;
  onAccept: (text: string) => void;
}

export function AIGenerateButton({ workAssignment, expectedOutput, onAccept }: AIGenerateButtonProps) {
  const { text, isStreaming, error, stream, stop, reset } = useAIStream();
  const isIdle = !isStreaming && !text && !error;

  const start = () =>
    stream("generate", `Work Assignment: ${workAssignment}\n\nExpected Output: ${expectedOutput}`);

  if (isIdle) {
    return (
      <Button type="button" variant="ghost" size="xs" onClick={start} className="text-muted-foreground">
        <Sparkles />
        Generate with AI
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
      onRetry={() => { reset(); start(); }}
      onDiscard={reset}
    />
  );
}
