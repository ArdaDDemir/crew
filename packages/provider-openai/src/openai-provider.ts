import type {
  ChatRequest,
  ChatMessage,
  Provider,
  ChatEvent,
} from "@crew/core";
import { parseSseChunk, splitSse } from "./sse";
import { formatProviderError } from "./format-error";

export function toOpenAiMessages(messages: ChatMessage[]): unknown[] {
  return messages.map((msg) => {
    if (msg.role === "assistant" && msg.tool_calls?.length) {
      return {
        role: "assistant",
        content: msg.content ? msg.content : null,
        tool_calls: msg.tool_calls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
        })),
      };
    }
    if (msg.role === "tool") {
      return {
        role: "tool",
        tool_call_id: msg.tool_call_id,
        content: msg.content,
      };
    }
    return { role: msg.role, content: msg.content };
  });
}

/** The slice of fetch we use, so a test can pass a plain function. */
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type OpenAICompatOptions = {
  apiKey: string;
  baseUrl?: string;
  fetch?: FetchFn;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** How long to wait for the usage that some servers send after the answer. */
  usageWaitMs?: number;
};

/** The next chunk, or nothing if it takes longer than `ms`. */
async function readWithin(reader: ReadableStreamDefaultReader<Uint8Array>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([reader.read(), late]);
  } finally {
    clearTimeout(timer);
  }
}

export class OpenAICompatProvider implements Provider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;
  private readonly retries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly usageWaitMs: number;

  constructor(opts: OpenAICompatOptions) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
    this.fetchFn = opts.fetch ?? fetch;
    this.retries = opts.retries ?? 2;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = opts.timeoutMs ?? 45_000;
    this.usageWaitMs = opts.usageWaitMs ?? 2000;
  }

  async *complete(req: ChatRequest): AsyncIterable<ChatEvent> {
    const tools = req.tools?.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/local/crew",
      "X-Title": "crew",
    };
    const body = JSON.stringify({
      model: req.model,
      messages: toOpenAiMessages(req.messages),
      tools: tools?.length ? tools : undefined,
      stream: true,
      // OpenRouter always reports usage and ignores this; other servers need it
      stream_options: { include_usage: true },
      reasoning: { enabled: true },
      reasoning_effort: req.effort || undefined,
    });

    let response: Response | undefined;
    let lastStatus = 0;
    let lastBody = "";
    for (let attempt = 0; attempt <= this.retries; attempt += 1) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        response = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body,
          signal: ctrl.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        const aborted =
          (err instanceof Error && err.name === "AbortError") ||
          (typeof err === "object" && err !== null && "name" in err && err.name === "AbortError");
        if (aborted) {
          yield {
            type: "error",
            message: `provider timeout after ${this.timeoutMs}ms — no HTTP response (OpenRouter activity will be empty)`,
          };
          yield { type: "done" };
          return;
        }
        yield {
          type: "error",
          message: `provider network: ${err instanceof Error ? err.message : String(err)}`,
        };
        yield { type: "done" };
        return;
      }
      clearTimeout(timer);
      if (response.ok) break;
      lastStatus = response.status;
      lastBody = await response.text();
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === this.retries) {
        yield {
          type: "error",
          message: formatProviderError(response.status, lastBody),
        };
        yield { type: "done" };
        return;
      }
      await this.sleep(1500 * (attempt + 1));
    }
    if (!response?.ok) {
      yield { type: "error", message: formatProviderError(lastStatus, lastBody) };
      yield { type: "done" };
      return;
    }
    const reader = response.body?.getReader();
    if (!reader) {
      yield { type: "error", message: "provider returned no body" };
      yield { type: "done" };
      return;
    }
    const decoder = new TextDecoder();
    let buffer = "";
    const toolAcc = new Map<number, { id: string; name: string; arguments: string }>();
    let usage: ChatEvent | undefined;
    let answered = false;
    let ended = false;
    while (!ended) {
      const next = answered ? await readWithin(reader, this.usageWaitMs) : await reader.read();
      if (!next || next.done) break;
      buffer += decoder.decode(next.value, { stream: true });
      const split = splitSse(buffer);
      buffer = split.rest;
      for (const frame of split.frames) {
        if (frame === "[DONE]") ended = true;
        for (const event of parseSseChunk(frame, toolAcc)) {
          // some servers repeat a running total, so only the last one counts
          if (event.type === "usage") usage = event;
          else if (event.type === "done") answered = true;
          else yield event;
        }
      }
    }
    void reader.cancel().catch(() => {});
    if (usage) yield usage;
    yield { type: "done" };
  }
}
