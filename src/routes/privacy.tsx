import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { CONTACT_DEVELOPER_HREF, DEVELOPER_EMAIL, SUPPORT_CC_EMAIL } from "@/lib/support";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — EmotionalA.ai" },
      {
        name: "description",
        content:
          "How EmotionalA.ai handles conversations, user-controlled memory, safety settings, and data deletion.",
      },
      { property: "og:title", content: "Privacy Policy — EmotionalA.ai" },
      {
        property: "og:description",
        content:
          "How EmotionalA.ai handles conversations, user-controlled memory, safety settings, and data deletion.",
      },
    ],
  }),
  component: PrivacyPolicy,
});

function PrivacyPolicy() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <article className="mx-auto w-full max-w-3xl space-y-8 px-5 py-16 sm:px-8 sm:py-24">
          <header className="space-y-4">
            <p className="eyebrow">Privacy Policy</p>
            <h1 className="display-heading text-4xl text-foreground sm:text-5xl">
              Your conversations stay under your control.
            </h1>
            <p className="text-sm text-muted-foreground">
              Effective for EmotionalA.ai (https://emotionalaai.vercel.app/)
            </p>
          </header>

          <section className="panel space-y-3 p-7 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">1. Account & Sign-In Data</h2>
            <p>
              When you sign in with email or Google OAuth, EmotionalA.ai receives only the basic
              account identifiers needed to authenticate you (such as your email address, display
              name, and profile picture if provided by Google). Authentication is handled through
              Supabase Auth.
            </p>
          </section>

          <section className="panel space-y-3 p-7 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">
              2. Conversations, Memory & Personalization
            </h2>
            <p>
              Your conversations, preferences, safety plans, and saved memories are stored privately
              and isolated to your user account using database row-level security.
            </p>
            <p>
              Memory is selective and user-controlled: you can view, add, edit, or delete individual
              memories, or clear all memories at any time in{" "}
              <Link to="/app/memory" className="text-foreground underline underline-offset-4">
                Memory
              </Link>{" "}
              and toggle memory or conversation storage in{" "}
              <Link to="/app/settings" className="text-foreground underline underline-offset-4">
                Settings
              </Link>
              . Temporary emotional states are not automatically saved as permanent memories.
            </p>
          </section>

          <section className="panel space-y-3 p-7 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">3. AI Processing</h2>
            <p>
              When you send a chat message, the message, recent conversation context, and your
              enabled preferences/memories are sent to our server-side language model provider
              solely to generate your reply. Analytics and feedback-based model improvement toggles
              are off by default.
            </p>
          </section>

          <section className="panel space-y-3 p-7 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">4. Export & Deletion</h2>
            <p>
              You can export a JSON copy of your records or permanently delete your conversations
              and account data directly from{" "}
              <Link to="/app/settings" className="text-foreground underline underline-offset-4">
                Settings
              </Link>
              . EmotionalA.ai never contacts third parties or trusted contacts automatically without
              your explicit configuration and permission.
            </p>
          </section>

          <section className="panel space-y-3 p-7 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">5. Contact Developer</h2>
            <p>
              For privacy questions, support, or data inquiries, contact{" "}
              <a
                href={CONTACT_DEVELOPER_HREF}
                className="text-foreground underline underline-offset-4"
              >
                {DEVELOPER_EMAIL}
              </a>{" "}
              (CC: {SUPPORT_CC_EMAIL}).
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
