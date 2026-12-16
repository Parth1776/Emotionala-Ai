import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/app/chat")({
  head: () => ({
    meta: [
      { title: "Conversation — EmotionalA.ai" },
      {
        name: "description",
        content:
          "A private, emotionally adaptive conversation that keeps track of context over time.",
      },
      { property: "og:title", content: "Conversation — EmotionalA.ai" },
      {
        property: "og:description",
        content: "A private, emotionally adaptive conversation space.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChatLayout,
});

// Conversation history now lives in the app sidebar.
function ChatLayout() {
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Outlet />
    </section>
  );
}
