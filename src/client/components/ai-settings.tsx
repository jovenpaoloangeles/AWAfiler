import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, DEFAULT_OPENROUTER_MODEL, type AIProvider } from "@/lib/api";
import { fetchModels, type ModelOption } from "@/lib/ai";

function ApiKeyField({
  provider,
  isSet,
  onChange,
}: {
  provider: AIProvider;
  isSet: boolean;
  onChange: () => void;
}) {
  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const id = `${provider.toLowerCase()}-api-key`;

  const update = (value: string | null, message: string) => {
    try {
      api.setApiKey(provider, value);
      setKey("");
      toast.success(message);
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save the key");
    }
  };

  return (
    <form
      className="space-y-1.5"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        update(key.trim(), `${provider} key saved`);
      }}
    >
      <Label htmlFor={id}>{provider} API key</Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            id={id}
            type={visible ? "text" : "password"}
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={isSet ? "Key is set. Enter a new one to replace it" : `Enter your ${provider} API key`}
            className="pr-9"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide key" : "Show key"}
            className="absolute inset-y-0 right-2 flex items-center text-muted-foreground hover:text-foreground"
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <Button type="submit" disabled={!key.trim()}>
          <Save className="size-4" />
          Save
        </Button>
        {isSet && (
          <Button
            type="button"
            variant="outline"
            aria-label={`Remove ${provider} key`}
            onClick={() => update(null, `${provider} key removed`)}
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
    </form>
  );
}

function ModelSelect({ model, onChange }: { model: string; onChange: () => void }) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchModels(controller.signal)
      .then(setModels)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  // The default and the saved model stay selectable even if the list doesn't load or drops them.
  const others = models.filter((m) => m.id !== DEFAULT_OPENROUTER_MODEL);
  const unlisted = model !== DEFAULT_OPENROUTER_MODEL && !others.some((m) => m.id === model);
  const group = (label: string, options: ModelOption[]) =>
    options.length > 0 && (
      <optgroup label={label}>
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </optgroup>
    );

  return (
    <div className="space-y-1.5">
      <Label htmlFor="openrouter-model">OpenRouter model</Label>
      <select
        id="openrouter-model"
        value={model}
        onChange={(e) => {
          try {
            api.setOpenRouterModel(e.target.value);
            toast.success("Model saved");
            onChange();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to save the model");
          }
        }}
        className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value={DEFAULT_OPENROUTER_MODEL}>Free Models Router (default)</option>
        {unlisted && <option value={model}>{model}</option>}
        {group("Free", others.filter((m) => m.free))}
        {group("Paid", others.filter((m) => !m.free))}
      </select>
      {failed && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          Couldn't load the model list. Your saved model still works; reopen Settings to try again.
        </p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          <span className="font-medium text-foreground">Daily limit:</span> OpenRouter allows 50 free-model
          requests a day, or 1,000 if you've bought at least 10 credits.{" "}
          <a
            href="https://openrouter.ai/docs/faq"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            Check current limits
          </a>
        </li>
        <li>
          <span className="font-medium text-foreground">Results may vary:</span> Free Models Router can use a
          different model for each request, so quality and speed can change. Choose a specific model for more
          consistent results, and always check AI text before you file it.
        </li>
      </ul>
    </div>
  );
}

export function AISettings() {
  const [settings, setSettings] = useState(() => api.getAiSettings());
  const reload = () => setSettings(api.getAiSettings());

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">AI Configuration</h2>
        <p className="text-sm text-muted-foreground">
          {settings.provider
            ? `AI features are using ${settings.provider}.`
            : "Add either key to turn on AI features."}{" "}
          If both keys are set, OpenRouter is used.
        </p>
      </div>
      <ApiKeyField provider="OpenRouter" isSet={settings.hasOpenRouterKey} onChange={reload} />
      {settings.hasOpenRouterKey && <ModelSelect model={settings.openRouterModel} onChange={reload} />}
      <ApiKeyField provider="Gemini" isSet={settings.hasGeminiKey} onChange={reload} />
      <p className="text-sm text-muted-foreground">
        Keys are stored in this browser and included in your backup files. Depending on your OpenRouter
        privacy settings, some model providers may keep or train on what you send, so leave out
        confidential work.
      </p>
    </div>
  );
}
