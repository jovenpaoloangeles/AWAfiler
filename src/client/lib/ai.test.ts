import { expect, test } from "bun:test";
import { openRouterError, readOpenRouterStream, toModelOptions } from "./ai";

async function read(text: string, size = 7) {
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size));
      c.close();
    },
  });
  let out = "";
  for await (const t of readOpenRouterStream(body)) out += t;
  return out;
}
const chunk = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

test("reads text split anywhere, skipping keep-alives and stopping at [DONE]", async () => {
  const stream = `: OPENROUTER PROCESSING\n\n${chunk("Piña ")}${chunk("₱5")}data: {"choices":[{"delta":{}}],"usage":{}}\n\ndata: [DONE]\n\n${chunk("no")}`;
  for (const size of [1, 7, 1000]) expect(await read(stream, size)).toBe("Piña ₱5");
});

test("reads a final line with no newline", async () => {
  expect(await read(chunk("end").trim())).toBe("end");
});

test("an error in the stream throws", async () => {
  const stream = `${chunk("partial")}data: {"error":{"code":429,"message":"busy"},"choices":[{"delta":{},"finish_reason":"error"}]}\n\n`;
  expect(read(stream)).rejects.toThrow("Details: busy");
});

test("openRouterError explains common failures", () => {
  expect(openRouterError(401)).toContain("rejected the key");
  expect(openRouterError(503, "down")).toBe("OpenRouter couldn't complete the request (503). Details: down");
});

test("toModelOptions marks free models, shows prices, and drops non-text models", () => {
  const options = toModelOptions([
    { id: "b", name: "Paid", pricing: { prompt: "0.00000025", completion: "0.0000015" } },
    { id: "a", name: "Free", pricing: { prompt: "0", completion: "0" } },
    { id: "c", name: "Router", pricing: { prompt: "-1", completion: "-1" } },
    { id: "d", name: "Images", architecture: { output_modalities: ["image"] } },
  ]);
  expect(options).toEqual([
    { id: "a", free: true, label: "Free" },
    { id: "b", free: false, label: "Paid ($0.25 in, $1.5 out per 1M tokens)" },
    { id: "c", free: false, label: "Router (price varies)" },
  ]);
});
