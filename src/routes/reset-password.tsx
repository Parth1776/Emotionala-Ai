import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Create a new password — EmotionalA.ai" },
      {
        name: "description",
        content: "Set a new password for your EmotionalA.ai account.",
      },
      { property: "og:title", content: "Create a new password — EmotionalA.ai" },
    ],
  }),
  component: ResetPasswordPage,
});

type RecoveryState = "checking" | "ready" | "google_only" | "invalid" | "success";

function evaluateStrength(value: string) {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;

  const labels = ["Too short", "Weak", "Fair", "Good", "Strong"] as const;
  return {
    score,
    label: value.length < 8 ? labels[0] : (labels[score] ?? "Weak"),
  };
}

function isGoogleOnlyUser(user: User | null): boolean {
  if (!user) return false;
  const identities = user.identities ?? [];
  if (identities.length > 0) {
    return (
      identities.some((item) => item.provider === "google") &&
      !identities.some((item) => item.provider === "email")
    );
  }
  const providers = (user.app_metadata?.["providers"] as string[] | undefined) ?? [];
  return providers.includes("google") && !providers.includes("email");
}

function parseUrlRecoveryContext() {
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const error = search.get("error") ?? hash.get("error");
  const errorCode = search.get("error_code") ?? hash.get("error_code");
  const errorDescription = search.get("error_description") ?? hash.get("error_description");
  const type = search.get("type") ?? hash.get("type");
  const hasCode = search.has("code");
  const hasAccessToken = hash.has("access_token");
  return {
    hasError: Boolean(error || errorCode),
    errorText: errorDescription || error || "This recovery link is invalid or has expired.",
    looksLikeRecovery: type === "recovery" || hasCode || hasAccessToken,
  };
}

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<RecoveryState>("checking");
  const [errorReason, setErrorReason] = useState(
    "This recovery link is invalid or has expired. Please request a new one.",
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const urlCtx = parseUrlRecoveryContext();

    if (urlCtx.hasError) {
      setErrorReason(urlCtx.errorText);
      setState("invalid");
      return;
    }

    const applySession = (user: User | null, fromRecoveryEvent = false) => {
      if (!active) return;
      if (!user) {
        if (!urlCtx.looksLikeRecovery) {
          setState("invalid");
        }
        return;
      }
      if (isGoogleOnlyUser(user)) {
        setState("google_only");
        return;
      }
      if (fromRecoveryEvent || urlCtx.looksLikeRecovery) {
        setState("ready");
        return;
      }
      // Without a recovery event or token in the URL, do not allow unauthorized password changes.
      setState("invalid");
    };

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        applySession(session?.user ?? null, true);
      } else if (event === "SIGNED_IN" && urlCtx.looksLikeRecovery) {
        applySession(session?.user ?? null, true);
      }
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setErrorReason("This recovery link is invalid or has expired.");
        setState("invalid");
        return;
      }
      if (data.session?.user) {
        applySession(data.session.user, urlCtx.looksLikeRecovery);
      } else if (!urlCtx.looksLikeRecovery) {
        setState("invalid");
      } else {
        // Give PKCE code exchange a brief moment to complete before marking invalid.
        setTimeout(() => {
          if (!active) return;
          supabase.auth.getSession().then(({ data: retry }) => {
            if (!active) return;
            if (retry.session?.user) {
              applySession(retry.session.user, true);
            } else {
              setState((current) => (current === "checking" ? "invalid" : current));
            }
          });
        }, 1200);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const strength = evaluateStrength(password);
  const mismatch = confirm.length > 0 && password !== confirm;

  async function handleReset(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setFormError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await supabase.auth.signOut();
      setState("success");
      toast.success("Password updated. Please sign in with your new password.");
      setTimeout(() => {
        navigate({ to: "/auth", replace: true });
      }, 1500);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Your recovery session has expired. Please request a new reset link.";
      setFormError(message);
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
          {state === "checking" && (
            <div className="panel p-7 text-center">
              <h1 className="display-heading text-2xl text-foreground">Verifying recovery link…</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Checking your password reset session.
              </p>
            </div>
          )}

          {state === "invalid" && (
            <div className="panel space-y-4 p-7">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
                <div className="space-y-2">
                  <h1 className="display-heading text-2xl text-foreground">
                    Recovery link expired or invalid
                  </h1>
                  <p className="text-sm leading-relaxed text-muted-foreground">{errorReason}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <Button asChild className="w-full rounded-full">
                  <Link to="/forgot-password">Request a new reset link</Link>
                </Button>
                <Button asChild variant="outline" className="w-full rounded-full">
                  <Link to="/auth">Back to Login</Link>
                </Button>
              </div>
            </div>
          )}

          {state === "google_only" && (
            <div className="panel space-y-4 p-7">
              <h1 className="display-heading text-2xl text-foreground">
                Google-managed authentication
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                This account uses Google sign-in without a separate password. Your Google account
                password must be changed through Google Account settings.
              </p>
              <Button asChild className="w-full rounded-full">
                <Link to="/auth">Back to Login</Link>
              </Button>
            </div>
          )}

          {state === "success" && (
            <div className="panel space-y-4 p-7 text-center">
              <CheckCircle2 className="mx-auto size-8 text-accent" strokeWidth={1.7} />
              <h1 className="display-heading text-2xl text-foreground">Password updated</h1>
              <p className="text-sm text-muted-foreground">
                Your password has been reset. Redirecting you to sign in…
              </p>
              <Button asChild className="w-full rounded-full">
                <Link to="/auth">Go to Login</Link>
              </Button>
            </div>
          )}

          {state === "ready" && (
            <>
              <h1 className="display-heading text-3xl text-foreground">Create a New Password</h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Choose a strong password of at least 8 characters for your EmotionalA.ai account.
              </p>

              <form onSubmit={handleReset} noValidate className="panel mt-8 space-y-4 p-7">
                <div className="space-y-2">
                  <Label htmlFor="newPassword">New Password</Label>
                  <div className="relative">
                    <Input
                      id="newPassword"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="new-password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>

                  {password.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={cn(
                              "h-1 rounded-full transition-colors",
                              password.length >= 8 && strength.score >= step
                                ? strength.score <= 1
                                  ? "bg-destructive"
                                  : strength.score === 2
                                    ? "bg-amber-500"
                                    : "bg-accent"
                                : "bg-border",
                            )}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Strength: <span className="text-foreground">{strength.label}</span> (minimum
                        8 characters; mix upper/lowercase, numbers, and symbols)
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirm ? "text" : "password"}
                      required
                      minLength={8}
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      autoComplete="new-password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      onClick={() => setShowConfirm((value) => !value)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                    >
                      {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  {mismatch && <p className="text-xs text-destructive">Passwords do not match.</p>}
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-destructive">
                    {formError}
                  </p>
                )}

                <Button
                  type="submit"
                  className="w-full rounded-full"
                  disabled={busy || password.length < 8 || password !== confirm}
                >
                  {busy ? "Resetting…" : "Reset Password"}
                </Button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
