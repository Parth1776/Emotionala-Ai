/**
 * MemoryService implementation (interim, language-model based).
 *
 * Selects a small number of durable, user-provided facts worth remembering.
 * It deliberately ignores temporary emotional states. Uses our free provider
 * layer and fails gracefully so chat responses are never interrupted.
 */
import type { MemoryCandidate, MemoryService } from "../ml/types.ts";
import {
  type AIExecutionDeps,
  requestChatCompletionWithRetry,
  resolveProviderCandidates,
} from "./provider.server.ts";

const CATEGORIES: MemoryCandidate["category"][] = [
  "important_event",
  "conversation_preference",
  "personal_context",
  "goal",
  "ongoing_project",
];

const INSTRUCTIONS = `You decide what, if anything, from the latest user message should be saved as long-term memory for a support assistant.

Save ONLY durable, user-provided information that will still matter in future conversations:
- conversation_preference: how they want to be spoken to (e.g. "Prefers direct, practical responses.")
- personal_context: stable facts about their life they shared (job, studies, city, relationships)
- goal: long-term goals
- ongoing_project: things they are working on over time
- important_event: specific upcoming or recent significant events (interview on a date, move, exam)
- Anything they explicitly ask you to remember (choose the best category).

NEVER save:
- temporary feelings or moods ("stressed today", "feeling low") — never turn them into traits
- diagnoses, medical labels, or guesses about their mental state
- anything already covered by the existing memories
- small talk, questions, or the assistant's own words

Write each memory as one short neutral third-person sentence ("Is preparing for a job interview at a design studio."). Most messages produce nothing. Return at most 3.

Respond with JSON only: {"memories":[{"category":"...","content":"..."}]}`;

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function createMemoryService(deps?: AIExecutionDeps): MemoryService {
  return {
    async propose({ text, assistantReply, existing }) {
      const provenance = { source: "mock_ml_service" as const, version: "llm-interim-0.3" };
      const candidatesConfigured = resolveProviderCandidates("memory", deps?.env);
      if (!candidatesConfigured.length) {
        return { candidates: [], ...provenance };
      }

      const { response } = await requestChatCompletionWithRetry({
        purpose: "memory",
        deps,
        buildBody: () => ({
          stream: false,
          temperature: 0.1,
          max_completion_tokens: 350,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: INSTRUCTIONS },
            {
              role: "user",
              content: JSON.stringify({
                existing_memories: (existing ?? []).map((m) => m.content),
                latest_user_message: text,
                assistant_reply_for_context: assistantReply?.slice(0, 1500) ?? "",
              }),
            },
          ],
        }),
      });

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const raw = payload.choices?.[0]?.message?.content ?? "";
      if (!raw.trim()) {
        return { candidates: [], ...provenance };
      }

      let parsed: { memories?: Array<{ category?: string; content?: string }> } = {};
      try {
        parsed = JSON.parse(extractJsonObject(raw)) as typeof parsed;
      } catch {
        return { candidates: [], ...provenance };
      }

      const seen = new Set((existing ?? []).map((m) => m.content.trim().toLowerCase()));
      const candidates = (parsed.memories ?? [])
        .filter(
          (m): m is MemoryCandidate =>
            !!m.content &&
            m.content.trim().length > 3 &&
            CATEGORIES.includes(m.category as MemoryCandidate["category"]),
        )
        .map((m) => ({ category: m.category, content: m.content.trim().slice(0, 300) }))
        .filter((m) => !seen.has(m.content.toLowerCase()))
        .slice(0, 3);

      return { candidates, ...provenance };
    },
  };
}
