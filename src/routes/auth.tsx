/** Authentication route supporting Email/Password sign-in, sign-up, password recovery, and Google Sign-In. */
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";

const DEFAULT_GOOGLE_CLIENT_ID =
  "288316785559-g71b68v831cost16v2g7g0htq90etvlm.apps.googleusercontent.com";
const GOOGLE_NONCE_STORAGE_KEY = "emotionala-google-oauth-nonce";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — EmotionalA.ai" },
      {
        name: "description",
        content:
          "Create an account or sign in to continue a private, emotionally adaptive conversation.",
      },
      { property: "og:title", content: "Sign in — EmotionalA.ai" },
      {
        property: "og:description",
        content:
          "Create an account or sign in to continue a private, emotionally adaptive conversation.",
      },
    ],
  }),
  component: AuthPage,
});

async function createNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawNonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return { rawNonce, hashedNonce };
}

function GoogleGlyph() {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white shadow-xs">
      <svg className="size-3.5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.4v3.09A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.39 14.32A7.19 7.19 0 0 1 5 12c0-.8.14-1.59.39-2.32V6.59H1.4A12 12 0 0 0 0 12c0 1.94.46 3.77 1.4 5.41l3.99-3.09Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.16 7.16 0 0 1 12 4.75Z"
        />
      </svg>
    </span>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && session) navigate({ to: "/app/chat" });
  }, [loading, session, navigate]);

  // Complete direct Google OpenID Connect callback when returned to /auth#id_token=...
  useEffect(() => {
    if (typeof window === "undefined" || !window.location.hash.includes("id_token=")) return;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const idToken = hashParams.get("id_token");
    if (!idToken) return;

    const rawNonce = window.sessionStorage.getItem(GOOGLE_NONCE_STORAGE_KEY) ?? undefined;
    window.sessionStorage.removeItem(GOOGLE_NONCE_STORAGE_KEY);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    setBusy(true);
    supabase.auth
      .signInWithIdToken({
        provider: "google",
        token: idToken,
        ...(rawNonce ? { nonce: rawNonce } : {}),
      })
      .then(({ error }) => {
        if (error) {
          toast.error(error.message || "Google sign-in didn't complete. Please try again.");
          return;
        }
        navigate({ to: "/app/chat" });
      })
      .catch(() => {
        toast.error("Google sign-in didn't complete. Please try again.");
      })
      .finally(() => {
        setBusy(false);
      });
  }, [navigate]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/app/chat`,
            data: { display_name: displayName },
          },
        });
        if (error) throw error;
        if (!data.session) {
          toast.success("Check your email to confirm your account.");
          return;
        }
        navigate({ to: "/app/chat" });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/app/chat" });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);

    if (import.meta.env["VITE_GOOGLE_DIRECT_OAUTH"] === "true") {
      try {
        const { rawNonce, hashedNonce } = await createNoncePair();
        window.sessionStorage.setItem(GOOGLE_NONCE_STORAGE_KEY, rawNonce);
        const clientId =
          import.meta.env["VITE_GOOGLE_CLIENT_ID"]?.trim() || DEFAULT_GOOGLE_CLIENT_ID;
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: `${window.location.origin}/auth`,
          response_type: "id_token",
          scope: "openid email profile",
          nonce: hashedNonce,
          prompt: "select_account",
        });
        window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
        return;
      } catch {
        setBusy(false);
        toast.error("Could not start Google sign-in. Please try again.");
        return;
      }
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth`,
      },
    });
    if (error) {
      setBusy(false);
      toast.error(error.message || "Google sign-in didn't complete. Please try again.");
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
          <h1 className="display-heading text-3xl text-foreground">
            {mode === "signin" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Conversations here are private to your account. You control what is stored and what is
            remembered.
          </p>

          <form onSubmit={handleSubmit} className="panel mt-8 space-y-4 p-7">
            {mode === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="displayName">Name</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="How should we address you?"
                  autoComplete="name"
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
              {mode === "signin" && (
                <div className="flex justify-end pt-0.5">
                  <Link
                    to="/forgot-password"
                    className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
            <div className="flex items-center gap-3">
              <span className="hairline flex-1" />
              <span className="text-xs text-muted-foreground">or</span>
              <span className="hairline flex-1" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="relative w-full justify-center rounded-full border-border bg-surface/90 py-5 text-sm font-medium text-foreground hover:bg-surface"
              onClick={handleGoogle}
              disabled={busy}
            >
              <span className="absolute left-2.5 flex items-center">
                <GoogleGlyph />
              </span>
              <span>Continue with Google</span>
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
            <button
              type="button"
              className="font-medium text-foreground underline-offset-4 hover:underline"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <p className="mt-8 text-center text-xs leading-relaxed text-muted-foreground">
            EmotionalA.ai is not a medical device, therapist, or emergency service.
          </p>
        </div>
      </main>
    </div>
  );
}
