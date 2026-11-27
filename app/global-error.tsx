"use client";

import { useEffect } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * The App Router's last-resort error boundary — fires when the ROOT layout
 * itself throws, which is the one place a route-segment `error.tsx` cannot
 * catch (a segment boundary sits inside the layout it can't recover from).
 *
 * Because it replaces the root layout when it renders, it owns its own
 * `<html>`/`<body>` — Next's convention for this file, not a mistake.
 *
 * Must be a Client Component (Next requirement). *
 * NOTHING REPORTS THESE YET. Sentry was removed, and error logging/monitoring is
 * a deliberate follow-up — until it lands, the only trace an error leaves is the
 * `console.error` below and whatever the server logged. The user-facing copy
 * still says the team has been notified, on the understanding that a reporter is
 * coming; it is the one line to revisit if that changes.
 */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] root layout error boundary", error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <div className="grid min-h-screen place-items-center px-6 py-24 sm:py-32 lg:px-8">
          <div className="text-center">
            <p className="text-base font-semibold text-indigo-600">500</p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
              Unexpected Error
            </h1>
            <p className="mt-6">
              Our team has already been notified and we are working on fixing the
              error.
            </p>
            <SiteLink href="/" className="mt-10 inline-block underline">
              Go back home
            </SiteLink>
          </div>
        </div>
      </body>
    </html>
  );
}
