# EmotionalA.ai

Emotionally adaptive AI conversational platform. Understand the person and the emotional context first; then decide how to interact.

Website: https://emotionalaai.vercel.app/

> Not a medical device, therapist, or emergency service. Signals are AI-generated estimates, not diagnoses.

## Architecture

```text
Browser (TanStack Start / React)
  └─ /api/chat (server route, verifies Supabase session)
       ├─ Mock ML Service layer  (src/lib/ml)   ← replace with trained models
       │    Emotion · Intent · Risk · InteractionPolicy · Trajectory · Memory
       ├─ LLMService (src/lib/ai) — language generation only
       └─ Supabase Postgres (row-level security per user)
```

- `src/lib/ml/types.ts` — provider-agnostic service contracts.
- `src/lib/ml/mock-services.ts` — **Mock ML Service**: transparent heuristics, not trained models.
- `src/lib/ai/llm.server.ts` — streams the reply text; never makes safety decisions.
- `src/lib/ai/memory.server.ts` — selective long-term memory extraction; ignores temporary moods.
- Model outputs live in `emotional_states` / `messages.model_metadata`, separate from user-visible content, and are never shown raw.
- Safety: backend sets `conversations.interaction_mode` to `normal` or `safety`; the UI adapts without code changes. No automatic contact of anyone.

## Development

1. Copy `.env.example` to `.env` and fill in your Supabase and AI provider credentials.
2. Install dependencies and run the dev server:

```bash
npm install
npm run dev
```

3. Validate types, linting, and production build:

```bash
npm run typecheck
npm run lint
npm run build
```

## Required Environment Variables

- `VITE_SUPABASE_URL` / `SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key
- `GROQ_API_KEY` — free server-side LLM API key from [Groq Console](https://console.groq.com/keys) (no credit card required; defaults to `openai/gpt-oss-20b` for low-latency chat with automatic fallback to `openai/gpt-oss-120b` / `qwen/qwen3.8-27b`)
- `GEMINI_API_KEY` _(optional)_ — secondary free fallback key from [Google AI Studio](https://aistudio.google.com/apikey) (no credit card required; defaults to `gemini-3.8-flash`)
