/**
 * Server-side free AI provider resolution, retry/failover logic, and SSE parsing.
 *
 * Primary provider: Groq Cloud Free Tier (https://console.groq.com/)
 *   - No credit card required, zero mandatory billing, does not train on API data by default.
 *   - Uses active OpenAI-compatible Chat Completions endpoint + free open-weight models.
 *
 * Optional secondary/fallback provider: Google Gemini AI Studio Free Tier
 *   - Enabled when GEMINI_API_KEY is configured (no credit card required).
 */

export type ProviderId = "groq" | "gemini" | "custom";
export type RequestPurpose = "chat" | "memory";

export type ProviderCandidate = {
  provider: ProviderId;
  url: string;
  apiKey: string;
  model: string;
  extraBody?: Record<string, unknown>;
};

export type AIProviderErrorCode =
  "missing_config" | "invalid_key" | "rate_limited" | "provider_unavailable" | "stream_error";

export type AIExecutionDeps = {
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  timeoutMs?: number;
};

const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_CHAT_MODEL = "openai/gpt-oss-120b";
const DEFAULT_GROQ_FALLBACK_MODEL = "openai/gpt-oss-20b";
const DEFAULT_GROQ_SECONDARY_FALLBACK_MODEL = "qwen/qwen3.8-27b";

const GEMINI_CHAT_COMPLETIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const DEFAULT_GEMINI_CHAT_MODEL = "gemini-3.8-flash";
const DEFAULT_GEMINI_MEMORY_MODEL = "gemini-3.5-flash-lite";

const DEFAULT_TIMEOUT_MS = 25_000;
const MAX_RETRY_AFTER_MS = 2_500;
const RETRY_BASE_DELAY_MS = 350;

export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(options: {
    code: AIProviderErrorCode;
    status: number;
    message: string;
    userMessage: string;
    retryAfterSeconds?: number;
  }) {
    super(options.message);
    this.name = "AIProviderError";
    this.code = options.code;
    this.status = options.status;
    this.userMessage = options.userMessage;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  readonly userMessage: string;
}

function uniqueModels(models: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    const trimmed = raw?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function groqExtraBody(model: string): Record<string, unknown> | undefined {
  // OpenAI GPT-OSS weights on Groq default reasoning_effort='medium' and stream reasoning tokens
  // unless disabled; keeping effort low and hiding chain-of-thought saves free-tier TPM and avoids leakage.
  if (model.startsWith("openai/gpt-oss-")) {
    return { reasoning_effort: "low", include_reasoning: false };
  }
  return undefined;
}

export function resolveProviderCandidates(
  purpose: RequestPurpose,
  env: Record<string, string | undefined> = process.env,
): ProviderCandidate[] {
  const candidates: ProviderCandidate[] = [];

  const groqKey = env["GROQ_API_KEY"]?.trim();
  if (groqKey) {
    const models =
      purpose === "memory"
        ? uniqueModels([
            env["GROQ_MEMORY_MODEL"] || env["GROQ_FALLBACK_MODEL"] || DEFAULT_GROQ_FALLBACK_MODEL,
            DEFAULT_GROQ_SECONDARY_FALLBACK_MODEL,
          ])
        : uniqueModels([
            env["GROQ_MODEL"] || DEFAULT_GROQ_CHAT_MODEL,
            env["GROQ_FALLBACK_MODEL"] || DEFAULT_GROQ_FALLBACK_MODEL,
            DEFAULT_GROQ_SECONDARY_FALLBACK_MODEL,
          ]);

    for (const model of models) {
      const extraBody = groqExtraBody(model);
      candidates.push({
        provider: "groq",
        url: GROQ_CHAT_COMPLETIONS_URL,
        apiKey: groqKey,
        model,
        ...(extraBody ? { extraBody } : {}),
      });
    }
  }

  const geminiKey = env["GEMINI_API_KEY"]?.trim();
  if (geminiKey) {
    const models =
      purpose === "memory"
        ? uniqueModels([
            env["GEMINI_MEMORY_MODEL"] || DEFAULT_GEMINI_MEMORY_MODEL,
            env["GEMINI_MODEL"] || DEFAULT_GEMINI_CHAT_MODEL,
          ])
        : uniqueModels([
            env["GEMINI_MODEL"] || DEFAULT_GEMINI_CHAT_MODEL,
            DEFAULT_GEMINI_MEMORY_MODEL,
          ]);

    for (const model of models) {
      candidates.push({
        provider: "gemini",
        url: GEMINI_CHAT_COMPLETIONS_URL,
        apiKey: geminiKey,
        model,
      });
    }
  }

  const customUrl = env["FREE_LLM_BASE_URL"]?.trim().replace(/\/+$/, "");
  const customKey = env["FREE_LLM_API_KEY"]?.trim();
  const customModel = env["FREE_LLM_MODEL"]?.trim();
  if (customUrl && customModel) {
    candidates.push({
      provider: "custom",
      url: customUrl.endsWith("/chat/completions") ? customUrl : `${customUrl}/chat/completions`,
      apiKey: customKey || "local-free-llm",
      model: customModel,
    });
  }

  return candidates;
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error("Request aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason instanceof Error ? signal.reason : new Error("Request aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseRetryAfterMs(headers: Headers): { ms: number; seconds: number } | null {
  const raw = headers.get("retry-after")?.trim();
  if (!raw) return null;
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return { ms: Math.ceil(numeric * 1000), seconds: Math.max(1, Math.ceil(numeric)) };
  }
  const timestamp = Date.parse(raw);
  if (Number.isFinite(timestamp)) {
    const deltaMs = Math.max(0, timestamp - Date.now());
    return { ms: deltaMs, seconds: Math.max(1, Math.ceil(deltaMs / 1000)) };
  }
  return null;
}

function sanitizeDetail(text: string): string {
  return text
    .replace(/\b(gsk_|AIza|sk-|Bearer\s+)[A-Za-z0-9._-]+/gi, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

function isTransientStatus(status: number): boolean {
  return (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

export async function requestChatCompletionWithRetry(options: {
  purpose: RequestPurpose;
  buildBody: (candidate: ProviderCandidate) => Record<string, unknown>;
  signal?: AbortSignal | undefined;
  deps?: AIExecutionDeps | undefined;
}): Promise<{ response: Response; candidate: ProviderCandidate }> {
  const env = options.deps?.env ?? process.env;
  const fetcher = options.deps?.fetcher ?? fetch;
  const sleep = options.deps?.sleep ?? defaultSleep;
  const timeoutMs = options.deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const candidates = resolveProviderCandidates(options.purpose, env);
  if (!candidates.length) {
    throw new AIProviderError({
      code: "missing_config",
      status: 503,
      message: "No free AI provider is configured (set GROQ_API_KEY or GEMINI_API_KEY).",
      userMessage: "The AI response service is not configured yet. Please check server setup.",
    });
  }

  let sawRateLimit = false;
  let maxRetryAfterSeconds: number | undefined;
  let sawAuthError = false;
  let lastErrorMessage = "No AI provider succeeded.";

  for (const candidate of candidates) {
    const maxAttemptsForCandidate = 2;

    for (let attempt = 1; attempt <= maxAttemptsForCandidate; attempt += 1) {
      if (options.signal?.aborted) {
        throw options.signal.reason instanceof Error
          ? options.signal.reason
          : new Error("Request aborted");
      }

      const timeoutController = new AbortController();
      const timeoutId = setTimeout(
        () => timeoutController.abort(new Error(`AI request timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
      const onOuterAbort = () => {
        timeoutController.abort(
          options.signal?.reason instanceof Error
            ? options.signal.reason
            : new Error("Request aborted"),
        );
      };
      options.signal?.addEventListener("abort", onOuterAbort, { once: true });

      let response: Response;
      try {
        const body = {
          model: candidate.model,
          ...candidate.extraBody,
          ...options.buildBody(candidate),
        };
        response = await fetcher(candidate.url, {
          method: "POST",
          signal: timeoutController.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${candidate.apiKey}`,
          },
          body: JSON.stringify(body),
        });
      } catch (err) {
        clearTimeout(timeoutId);
        options.signal?.removeEventListener("abort", onOuterAbort);
        if (options.signal?.aborted) throw err;

        lastErrorMessage = `${candidate.provider}/${candidate.model} network error: ${
          err instanceof Error ? sanitizeDetail(err.message) : "request failed"
        }`;
        if (attempt < maxAttemptsForCandidate) {
          await sleep(RETRY_BASE_DELAY_MS * attempt, options.signal);
          continue;
        }
        break;
      }

      clearTimeout(timeoutId);
      options.signal?.removeEventListener("abort", onOuterAbort);

      if (response.ok && response.body) {
        return { response, candidate };
      }

      const detail = sanitizeDetail(await response.text().catch(() => ""));
      lastErrorMessage = `${candidate.provider}/${candidate.model} HTTP ${response.status}${
        detail ? `: ${detail}` : ""
      }`;

      if (response.status === 401 || response.status === 403) {
        sawAuthError = true;
        // Skip remaining models for the same provider key, but allow fallback to another configured provider.
        break;
      }

      if (response.status === 429) {
        sawRateLimit = true;
        const retryAfter = parseRetryAfterMs(response.headers);
        if (retryAfter) {
          maxRetryAfterSeconds = Math.max(maxRetryAfterSeconds ?? 1, retryAfter.seconds);
        }
        if (attempt < maxAttemptsForCandidate) {
          const waitMs = Math.min(retryAfter?.ms ?? RETRY_BASE_DELAY_MS * 2, MAX_RETRY_AFTER_MS);
          if (retryAfter && retryAfter.ms > MAX_RETRY_AFTER_MS) {
            // Long cooldown requested: immediately try next fallback model/provider instead of stalling.
            break;
          }
          await sleep(waitMs, options.signal);
          continue;
        }
        break;
      }

      if (isTransientStatus(response.status) && attempt < maxAttemptsForCandidate) {
        await sleep(RETRY_BASE_DELAY_MS * attempt, options.signal);
        continue;
      }

      // 400/404 (e.g. model retired or unsupported parameter): fall through cleanly to next fallback model.
      break;
    }

    if (sawAuthError) {
      // Do not keep retrying other models under the same rejected API key; continue only if another provider exists.
      const currentProviderIndex = candidates.findIndex(
        (c) => c.provider === candidate.provider && c.model === candidate.model,
      );
      const hasOtherProvider = candidates
        .slice(currentProviderIndex + 1)
        .some((c) => c.provider !== candidate.provider);
      if (!hasOtherProvider) {
        throw new AIProviderError({
          code: "invalid_key",
          status: 503,
          message: lastErrorMessage,
          userMessage:
            "The AI service credentials need attention on the server. Please contact support or verify your provider key.",
        });
      }
    }
  }

  if (sawRateLimit) {
    const waitHint = maxRetryAfterSeconds
      ? ` Please wait about ${Math.min(maxRetryAfterSeconds, 60)} seconds and try again.`
      : " Please wait a moment and try again.";
    throw new AIProviderError({
      code: "rate_limited",
      status: 429,
      message: lastErrorMessage,
      userMessage: `The free AI service is receiving high demand right now.${waitHint}`,
      ...(maxRetryAfterSeconds !== undefined ? { retryAfterSeconds: maxRetryAfterSeconds } : {}),
    });
  }

  throw new AIProviderError({
    code: "provider_unavailable",
    status: 502,
    message: lastErrorMessage,
    userMessage: "The response service is temporarily unavailable. Please try again.",
  });
}

/** Parses OpenAI-compatible Chat Completions SSE frames into plain text deltas. */
export function chatCompletionsToTextStream(
  body: ReadableStream<Uint8Array>,
): ReadableStream<string> {
  const decoder = new TextDecoder();
  let buffer = "";

  return new ReadableStream<string>({
    async start(controller) {
      const reader = body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;

            try {
              const event = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string | null } }>;
                error?: { message?: string };
              };
              if (event.error) {
                controller.error(
                  new AIProviderError({
                    code: "stream_error",
                    status: 502,
                    message: sanitizeDetail(event.error.message ?? "AI stream error"),
                    userMessage: "The response was interrupted. Please try sending again.",
                  }),
                );
                return;
              }
              const delta = event.choices?.[0]?.delta?.content;
              if (typeof delta === "string" && delta.length > 0) {
                controller.enqueue(delta);
              }
            } catch {
              // Ignore keep-alive comments or partial SSE lines cleanly.
            }
          }
        }
        const trailing = buffer.trim();
        if (trailing.startsWith("data:")) {
          const payload = trailing.slice(5).trim();
          if (payload && payload !== "[DONE]") {
            try {
              const event = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string | null } }>;
              };
              const delta = event.choices?.[0]?.delta?.content;
              if (typeof delta === "string" && delta.length > 0) {
                controller.enqueue(delta);
              }
            } catch {
              // Ignore trailing incomplete frame.
            }
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

export function describeSanitizedError(error: unknown): {
  code: string;
  status: number;
  message: string;
} {
  if (error instanceof AIProviderError) {
    return {
      code: error.code,
      status: error.status,
      message: error.message,
    };
  }
  return {
    code: "unexpected_error",
    status: 502,
    message: error instanceof Error ? sanitizeDetail(error.message) : "Unknown error",
  };
}
