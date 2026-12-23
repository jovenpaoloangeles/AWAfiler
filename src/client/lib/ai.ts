import { GoogleGenAI } from "@google/genai";
import { api } from "./api";

const GEMINI_MODEL = "gemini-flash-lite-latest";
const OPENROUTER_URL = "https://openrouter.ai/api/v1";

interface AIRequest {
  system: string;
  prompt: string;
  signal: AbortSignal;
  temperature?: number;
}

/** Stream a reply. Uses OpenRouter when its key is set, otherwise Gemini. */
export async function* streamAI(request: AIRequest): AsyncGenerator<string> {
  const { gemini_api_key, openrouter_api_key } = api.getRawData().profile;
  let source: AsyncGenerator<string>;
  if (openrouter_api_key) source = streamOpenRouter(request, openrouter_api_key, api.getAiSettings().openRouterModel);
  else if (gemini_api_key) source = streamGemini(request, gemini_api_key);
  else throw new Error("No AI key is set. Add an OpenRouter or Gemini key in Settings.");

  let empty = true;
  for await (const text of source) {
    if (request.signal.aborted) return;
    empty = false;
    yield text;
  }
  if (empty && !request.signal.aborted)
    throw new Error("The AI returned no text. Try again, or choose another model in Settings.");
}

async function* streamGemini({ system, prompt, signal, temperature }: AIRequest, apiKey: string) {
  const response = await new GoogleGenAI({ apiKey }).models.generateContentStream({
    model: GEMINI_MODEL,
    contents: prompt,
    config: { systemInstruction: system, temperature, abortSignal: signal },
  });
  for await (const chunk of response) if (chunk.text) yield chunk.text;
}

async function* streamOpenRouter(
  { system, prompt, signal, temperature }: AIRequest,
  apiKey: string,
  model: string
) {
  const response = await fetch(`${OPENROUTER_URL}/chat/completions`, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: true,
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    throw new Error(openRouterError(response.status, body?.error?.message));
  }
  yield* readOpenRouterStream(response.body);
}

export function openRouterError(status: number, detail?: string): string {
  const hints: Record<number, string> = {
    401: "OpenRouter rejected the key. Check it in Settings.",
    402: "Your OpenRouter account needs credits for this model. Choose a free one in Settings.",
    429: "OpenRouter's limit was reached or the model is busy. Try again later, or choose another model in Settings.",
  };
  const hint = hints[status] ?? `OpenRouter couldn't complete the request (${status}).`;
  return detail ? `${hint} Details: ${detail}` : hint;
}

/** Read the reply text out of OpenRouter's event stream. */
export async function* readOpenRouterStream(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop()!; // the last piece may be half a line
      for (const line of lines) {
        if (!line.startsWith("data:")) continue; // blank lines and ": keep-alive" comments
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        const chunk = JSON.parse(data);
        // The status is already 200 by now, so failures arrive as a chunk.
        if (chunk.error) throw new Error(openRouterError(Number(chunk.error.code), chunk.error.message));
        const text = chunk.choices?.[0]?.delta?.content;
        if (text) yield text as string;
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export interface ModelOption {
  id: string;
  label: string;
  free: boolean;
}

interface RawModel {
  id: string;
  name: string;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { output_modalities?: string[] };
}

/** Text models by name, labelled with their price per million tokens. */
export function toModelOptions(models: RawModel[]): ModelOption[] {
  return models
    .filter((m) => m.architecture?.output_modalities?.includes("text") ?? true)
    .map((m) => {
      const input = Number(m.pricing?.prompt ?? -1);
      const output = Number(m.pricing?.completion ?? -1);
      const free = input === 0 && output === 0;
      const perMillion = (n: number) => `$${Number((n * 1e6).toFixed(2))}`;
      const price =
        input < 0 || output < 0 ? "price varies" : `${perMillion(input)} in, ${perMillion(output)} out per 1M tokens`;
      return { id: m.id, free, label: free ? m.name : `${m.name} (${price})` };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The public model list. Needs no key. */
export async function fetchModels(signal: AbortSignal): Promise<ModelOption[]> {
  const response = await fetch(`${OPENROUTER_URL}/models`, { signal });
  if (!response.ok) throw new Error(`OpenRouter model list: ${response.status}`);
  return toModelOptions((await response.json()).data);
}
