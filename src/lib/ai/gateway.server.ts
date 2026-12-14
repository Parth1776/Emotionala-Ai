import { createGatewayRunIdFetch } from "./run-id";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
const GATEWAY_RESPONSES_URL = "https://ai.gateway.lovable.dev/v1/responses";
const DEFAULT_GATEWAY_MODEL = "openai/gpt-6-astra";

type ProviderConfig = {
  url: string;
  model: string;
  headers: Record<string, string>;
  fetcher: typeof fetch;
};

/**
 * Resolves the active server-side Responses API provider.
 * Prefers standard OPENAI_API_KEY when set, and preserves legacy gateway compatibility.
 */
export function resolveResponsesProvider(runId?: string): ProviderConfig | null {
  const openaiKey = process.env["OPENAI_API_KEY"]?.trim();
  if (openaiKey) {
    const baseUrl = process.env["OPENAI_BASE_URL"]?.trim().replace(/\/+$/, "");
    return {
      url: baseUrl ? `${baseUrl}/responses` : OPENAI_RESPONSES_URL,
      model: process.env["OPENAI_MODEL"]?.trim() || DEFAULT_OPENAI_MODEL,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      fetcher: fetch,
    };
  }

  const gatewayKey = process.env["LOVABLE_API_KEY"]?.trim();
  if (gatewayKey) {
    const gateway = createGatewayRunIdFetch(runId);
    return {
      url: GATEWAY_RESPONSES_URL,
      model: DEFAULT_GATEWAY_MODEL,
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": gatewayKey,
        "X-Lovable-AIG-SDK": "fetch",
      },
      fetcher: gateway.fetch,
    };
  }

  return null;
}
