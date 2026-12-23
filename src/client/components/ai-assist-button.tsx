import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAIStream } from "@/hooks/use-ai-stream";
import { AIStreamPanel } from "@/components/ai-stream-panel";

interface AIAssistButtonProps {
  value: string;
  onAccept: (text: string) => void;
  onAcceptAssignment?: (assignment: string) => void;
  mode: "revise" | "expand";
}

function parseReviseResponse(text: string): { title: string; bullets: string } {
  const lines = text.split("\n");
  const titleLine = lines.find((l) => l.startsWith("Title:"));
  const title = titleLine ? titleLine.replace(/^Title:\s*/, "").trim() : "";
  const bullets = lines.filter((l) => l.trimStart().startsWith("-")).join("\n");
  return { title, bullets };
}

export function AIAssistButton({ value, onAccept, onAcceptAssignment, mode }: AIAssistButtonProps) {
  const { text, isStreaming, error, stream, stop, reset } = useAIStream();
  const isIdle = !isStreaming && !text && !error;

  if (isIdle) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => stream(mode, value)}
        disabled={!value.trim()}
        className="text-muted-foreground"
      >
        <Sparkles />
        {mode === "revise" ? "Revise with AI" : "Expand with AI"}
      </Button>
    );
  }

  const handleAccept = () => {
    if (mode === "revise") {
      const { title, bullets } = parseReviseResponse(text);
      onAccept(bullets || text);
      if (title && onAcceptAssignment) onAcceptAssignment(title);
    } else {
      onAccept(text);
    }
    reset();
  };

  return (
    <AIStreamPanel
      text={text}
      isStreaming={isStreaming}
      error={error}
      onStop={stop}
      onAccept={handleAccept}
      onRetry={() => { reset(); stream(mode, value); }}
      onDiscard={reset}
    />
  );
}
