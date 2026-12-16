/** Authentication route supporting Email/Password sign-in, sign-up, and Google Sign-In. */
import { useCallback, useEffect, useRef, useState } from "react";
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

type GoogleCredentialResponse = {
  credential?: string;
};

type GoogleAccountsIdApi = {
  initialize: (config: {
    client_id: string;
    nonce?: string;
    ux_mode?: "popup" | "redirect";
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      width?: number;
      logo_alignment?: "left" | "center";
    },
  ) => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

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

function AuthPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const rawNonceRef = useRef<string>("");
  const gisInitializedRef = useRef(false);

  const googleClientId =
    import.meta.env["VITE_GOOGLE_CLIENT_ID"]?.trim() || DEFAULT_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!loading && session) navigate({ to: "/app/chat" });
  }, [loading, session, navigate]);

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      const token = response.credential;
      if (!token) return;
      setBusy(true);
      try {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token,
          nonce: rawNonceRef.current,
        });
        if (error) throw error;
        navigate({ to: "/app/chat" });
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Google sign-in didn't complete. Please try again.",
        );
      } finally {
        setBusy(false);
      }
    },
    [navigate],
  );

  useEffect(() => {
    if (!googleClientId || typeof window === "undefined") return;
    let cancelled = false;
    let rafId: number | undefined;

    const initGoogleButton = async () => {
      const api = window.google?.accounts?.id;
      const container = googleBtnRef.current;
      if (!api || !container || cancelled || gisInitializedRef.current) return;

      const { rawNonce, hashedNonce } = await createNoncePair();
      if (cancelled || gisInitializedRef.current) return;
      gisInitializedRef.current = true;
      rawNonceRef.current = rawNonce;

      const isDark = document.documentElement.classList.contains("dark");
      api.initialize({
        client_id: googleClientId,
        nonce: hashedNonce,
        ux_mode: "popup",
        callback: handleGoogleCredential,
      });

      const parentWidth = container.parentElement?.clientWidth ?? 360;
      api.renderButton(container, {
        theme: isDark ? "filled_black" : "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        width: Math.min(360, Math.max(240, parentWidth)),
      });
      setGisReady(true);
    };

    const scheduleInit = () => {
      rafId = window.requestAnimationFrame(() => {
        void initGoogleButton();
      });
    };

    if (window.google?.accounts?.id) {
      scheduleInit();
      return () => {
        cancelled = true;
        if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      };
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    const script = existing ?? document.createElement("script");
    if (!existing) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => {
      scheduleInit();
    };
    const onError = () => {
      if (!cancelled) setGisReady(false);
    };
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);

    return () => {
      cancelled = true;
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
  }, [googleClientId, handleGoogleCredential]);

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
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
            <div className="flex items-center gap-3">
              <span className="hairline flex-1" />
              <span className="text-xs text-muted-foreground">or</span>
              <span className="hairline flex-1" />
            </div>
            <div className="space-y-2">
              <div
                ref={googleBtnRef}
                className="flex justify-center"
                style={gisReady ? { minHeight: 42 } : { height: 0, overflow: "hidden", opacity: 0 }}
              />
              {!gisReady && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-full"
                  onClick={handleGoogle}
                  disabled={busy}
                >
                  Continue with Google
                </Button>
              )}
              {gisReady && (
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={busy}
                  className="block w-full text-center text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Use standard redirect sign-in instead
                </button>
              )}
            </div>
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
