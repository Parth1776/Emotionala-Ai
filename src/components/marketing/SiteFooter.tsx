import { Link } from "@tanstack/react-router";
import { Wordmark } from "@/components/Wordmark";
import { CONTACT_DEVELOPER_HREF, DEVELOPER_EMAIL, SUPPORT_CC_EMAIL } from "@/lib/support";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface/65 backdrop-blur-md">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm space-y-3">
            <Wordmark />
            <p className="text-sm leading-relaxed text-muted-foreground">
              This product is not a medical device, therapist, or emergency service. If you are in
              immediate danger, contact local emergency services or a trusted person nearby.
            </p>
          </div>
          <nav className="flex flex-col gap-2 text-sm text-muted-foreground">
            <Link to="/how-it-works" className="transition-colors hover:text-foreground">
              How it works
            </Link>
            <Link to="/auth" className="transition-colors hover:text-foreground">
              Start a conversation
            </Link>
            <Link to="/privacy" className="transition-colors hover:text-foreground">
              Privacy Policy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-foreground">
              Terms of Service
            </Link>
            <a href={CONTACT_DEVELOPER_HREF} className="transition-colors hover:text-foreground">
              Contact developer
            </a>
          </nav>
        </div>
        <div className="mt-10 flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Emotional signals shown in this product are AI-generated estimates, not medical
            measurements or diagnoses.
          </p>
          <p>
            Developer:{" "}
            <a
              href={CONTACT_DEVELOPER_HREF}
              className="text-foreground underline-offset-4 hover:underline"
            >
              {DEVELOPER_EMAIL}
            </a>{" "}
            (CC: {SUPPORT_CC_EMAIL})
          </p>
        </div>
      </div>
    </footer>
  );
}
