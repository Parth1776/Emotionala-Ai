/**
 * LLMService implementation backed by our free server-side AI provider layer.
 *
 * This produces the user-visible language of a reply only. It does NOT perform
 * emotion understanding, distress detection or interaction-strategy selection —
 * those decisions come from the services in `src/lib/ml` and are passed in as
 * instructions. Safety-critical decisions must never rely solely on this layer.
 */

import type { LLMService } from "../ml/types.ts";
import {
  type AIExecutionDeps,
  chatCompletionsToTextStream,
  requestChatCompletionWithRetry,
} from "./provider.server.ts";

export function createLLMService(deps?: AIExecutionDeps): LLMService {
  return {
    async streamReply({ systemPrompt, messages, signal }) {
      const { response } = await requestChatCompletionWithRetry({
        purpose: "chat",
        signal,
        deps,
        buildBody: () => ({
          stream: true,
          temperature: 0.7,
          max_completion_tokens: 450,
          messages: [
            { role: "system", content: systemPrompt },
            ...messages.map((message) => ({ role: message.role, content: message.content })),
          ],
        }),
      });

      if (!response.body) {
        throw new Error("AI provider returned an empty response stream.");
      }

      return chatCompletionsToTextStream(response.body);
    },
  };
}
