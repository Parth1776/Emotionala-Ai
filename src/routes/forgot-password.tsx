import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Forgot password — EmotionalA.ai" },
      {
        name: "description",
        content: "Request a password recovery link for your EmotionalA.ai account.",
      },
      { property: "og:title", content: "Forgot password — EmotionalA.ai" },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("rate") || error.status === 429) {
          throw new Error("Too many reset requests. Please wait a moment and try again.");
        }
        if (lower.includes("network") || lower.includes("fetch")) {
          throw new Error("Network error. Please check your connection and try again.");
        }
        // Do not reveal whether the email address is registered.
      }
      setSent(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not send the reset link right now.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Link to="/">
          <Wordmark />
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <h1 className="display-heading text-3xl text-foreground">Forgot your password?</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            No worries. Enter your registered email address and we&apos;ll send you a password reset
            link.
          </p>

          {sent ? (
            <div className="panel mt-8 space-y-4 p-7">
              <div className="flex items-start gap-3">
                <MailCheck className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={1.7} />
                <div className="space-y-2 text-sm leading-relaxed">
                  <p className="font-medium text-foreground">Check your inbox</p>
                  <p className="text-muted-foreground">
                    If an account exists for <span className="text-foreground">{email.trim()}</span>
                    , we&apos;ve sent a password reset link. The link expires after a short time.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full rounded-full"
                onClick={() => setSent(false)}
              >
                Send another link
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="panel mt-8 space-y-4 p-7">
              <div className="space-y-2">
                <Label htmlFor="recoveryEmail">Email</Label>
                <Input
                  id="recoveryEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>
              {errorMessage && (
                <p role="alert" className="text-xs text-destructive">
                  {errorMessage}
                </p>
              )}
              <Button type="submit" className="w-full rounded-full" disabled={busy}>
                {busy ? "Sending…" : "Send Reset Link"}
              </Button>
            </form>
          )}

          <div className="mt-6 text-center">
            <Link
              to="/auth"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline"
            >
              <ArrowLeft className="size-3.5" />
              Back to Login
            </Link>
          </div>

          <p className="mt-8 text-center text-xs leading-relaxed text-muted-foreground">
            Signed up with Google only? Use &ldquo;Continue with Google&rdquo; on the login page —
            your Google account password must be changed through Google.
          </p>
        </div>
      </main>
    </div>
  );
}
