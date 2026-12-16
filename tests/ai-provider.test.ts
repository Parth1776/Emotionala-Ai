import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createLLMService } from "../src/lib/ai/llm.server.ts";
import { createMemoryService } from "../src/lib/ai/memory.server.ts";
import {
  AIProviderError,
  describeSanitizedError,
  resolveProviderCandidates,
} from "../src/lib/ai/provider.server.ts";

async function readStream(stream: ReadableStream<string>): Promise<string> {
  const reader = stream.getReader();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += value;
  }
  return out;
}

async function withMockServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
  fn: (baseUrl: string) => Promise<void>,
) {
  const server = http.createServer((req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => handler(req, raw, res));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test("resolves Groq free-tier defaults and ignores legacy OpenAI variables", () => {
  const onlyOpenAi = resolveProviderCandidates("chat", {
    OPENAI_API_KEY: "sk-legacy-should-ignore",
  });
  assert.equal(onlyOpenAi.length, 0);

  const groqChat = resolveProviderCandidates("chat", { GROQ_API_KEY: "gsk_test_key" });
  assert.deepEqual(
    groqChat.map((c) => ({ provider: c.provider, model: c.model })),
    [
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
      { provider: "groq", model: "qwen/qwen3.8-27b" },
    ],
  );
  assert.deepEqual(groqChat[0]?.extraBody, { reasoning_effort: "low", include_reasoning: false });
  assert.equal(groqChat[2]?.extraBody, undefined);

  const groqMemory = resolveProviderCandidates("memory", {
    GROQ_API_KEY: "gsk_test_key",
    GEMINI_API_KEY: "AIzaTestKey",
  });
  assert.deepEqual(
    groqMemory.map((c) => `${c.provider}:${c.model}`),
    [
      "groq:openai/gpt-oss-20b",
      "groq:qwen/qwen3.8-27b",
      "gemini:gemini-3.5-flash-lite",
      "gemini:gemini-3.8-flash",
    ],
  );
});

test("streams chat completions over HTTP SSE while suppressing reasoning fields", async () => {
  const capturedPayloads: Array<Record<string, unknown>> = [];

  await withMockServer(
    (req, body, res) => {
      assert.equal(req.headers.authorization, "Bearer test-free-token");
      capturedPayloads.push(JSON.parse(body) as Record<string, unknown>);
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
      res.write('data: {"choices":[{"delta":{"reasoning":"internal thought"}}]}\n\n');
      res.write('data: {"choices":[{"delta":{"content":"I hear "}}]}\n');
      res.write('data: {"choices":[{"delta":{"content":"how heavy "}}');
      setTimeout(() => {
        res.write(']}\n\ndata: {"choices":[{"delta":{"content":"today feels."}}]}\n\n');
        res.write("data: [DONE]\n\n");
        res.end();
      }, 15);
    },
    async (baseUrl) => {
      const llm = createLLMService({
        env: {
          FREE_LLM_BASE_URL: baseUrl,
          FREE_LLM_API_KEY: "test-free-token",
          FREE_LLM_MODEL: "openai/gpt-oss-120b",
        },
        sleep: async () => {},
      });

      const stream = await llm.streamReply({
        systemPrompt: "Be supportive.",
        messages: [{ role: "user", content: "I feel overwhelmed." }],
      });
      const text = await readStream(stream);

      assert.equal(text, "I hear how heavy today feels.");
      assert.equal(capturedPayloads.length, 1);
      assert.equal(capturedPayloads[0]?.["stream"], true);
    },
  );
});

test("retries bounded 429 rate limits and falls back automatically to next free candidate", async () => {
  let hits = 0;
  const modelsSeen: string[] = [];

  const fakeFetch: typeof fetch = async (_url, init) => {
    hits += 1;
    const parsed = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
    modelsSeen.push(parsed.model ?? "");

    if (hits <= 2) {
      return new Response(JSON.stringify({ error: { message: "Rate limit reached" } }), {
        status: 429,
        headers: { "Retry-After": "1" },
      });
    }

    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode('data: {"choices":[{"delta":{"content":"Fallback reply worked."}}]}\n\n'),
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    return new Response(body, { status: 200 });
  };

  const sleepCalls: number[] = [];
  const llm = createLLMService({
    env: { GROQ_API_KEY: "gsk_fake_key_123456" },
    fetcher: fakeFetch,
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  const stream = await llm.streamReply({
    systemPrompt: "Test",
    messages: [{ role: "user", content: "Hello" }],
  });
  const text = await readStream(stream);

  assert.equal(text, "Fallback reply worked.");
  assert.deepEqual(modelsSeen, [
    "openai/gpt-oss-120b",
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
  ]);
  assert.deepEqual(sleepCalls, [1000]);
});

test("fails over from exhausted Groq provider to free Gemini fallback when configured", async () => {
  const providersHit: string[] = [];

  const fakeFetch: typeof fetch = async (url) => {
    const u = String(url);
    providersHit.push(u);
    if (u.includes("api.groq.com")) {
      return new Response(JSON.stringify({ error: { message: "Daily limit exhausted" } }), {
        status: 429,
        headers: { "Retry-After": "120" },
      });
    }
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(
          enc.encode('data: {"choices":[{"delta":{"content":"Served via Gemini fallback."}}]}\n\n'),
        );
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    return new Response(body, { status: 200 });
  };

  const llm = createLLMService({
    env: {
      GROQ_API_KEY: "gsk_fake_key_123456",
      GEMINI_API_KEY: "AIzaFakeKey123456",
    },
    fetcher: fakeFetch,
    sleep: async () => {},
  });

  const stream = await llm.streamReply({
    systemPrompt: "Test",
    messages: [{ role: "user", content: "Hi" }],
  });
  const text = await readStream(stream);

  assert.equal(text, "Served via Gemini fallback.");
  assert.ok(providersHit.some((u) => u.includes("api.groq.com")));
  assert.ok(providersHit.some((u) => u.includes("generativelanguage.googleapis.com")));
});

test("sanitizes invalid API key errors without leaking secrets", async () => {
  const secretKey = "gsk_super_secret_should_never_appear";
  const fakeFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        error: { message: `Invalid API Key: ${secretKey}` },
      }),
      { status: 401 },
    );

  const llm = createLLMService({
    env: { GROQ_API_KEY: secretKey },
    fetcher: fakeFetch,
    sleep: async () => {},
  });

  await assert.rejects(
    () =>
      llm.streamReply({
        systemPrompt: "Test",
        messages: [{ role: "user", content: "Hi" }],
      }),
    (err: unknown) => {
      assert(err instanceof AIProviderError);
      assert.equal(err.code, "invalid_key");
      assert.equal(err.status, 503);
      assert.equal(err.message.includes(secretKey), false);
      assert.equal(err.userMessage.includes(secretKey), false);
      assert.equal(describeSanitizedError(err).message.includes(secretKey), false);
      return true;
    },
  );
});

test("extracts, cleans, and deduplicates memories using free JSON response endpoint", async () => {
  await withMockServer(
    (_req, body, res) => {
      const parsed = JSON.parse(body) as { response_format?: { type?: string }; stream?: boolean };
      assert.equal(parsed.stream, false);
      assert.equal(parsed.response_format?.type, "json_object");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"memories":[{"category":"goal","content":"Wants to prepare for a software interview."},{"category":"personal_context","content":"Works remotely from Pune."},{"category":"invalid_cat","content":"Ignore me"},{"category":"goal","content":"Wants to prepare for a software interview."}]}\n```',
              },
            },
          ],
        }),
      );
    },
    async (baseUrl) => {
      const memory = createMemoryService({
        env: {
          FREE_LLM_BASE_URL: baseUrl,
          FREE_LLM_MODEL: "openai/gpt-oss-20b",
        },
        sleep: async () => {},
      });

      const result = await memory.propose({
        text: "I have a software interview coming up next month.",
        assistantReply: "Thanks for sharing that.",
        existing: [{ category: "goal", content: "Wants to prepare for a software interview." }],
      });

      assert.deepEqual(result.candidates, [
        { category: "personal_context", content: "Works remotely from Pune." },
      ]);
    },
  );
});
