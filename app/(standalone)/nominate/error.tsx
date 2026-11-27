"use client";

import { useEffect } from "react";
import s from "./_components/nominate.module.css";

/**
 * Route backstop. Reads degrade to their empty shapes (`_lib/data.ts`), so this
 * renders only for something outside them — a throw in a step's server render
 * or an island. It renders inside the layout's frame (`s.root`) and rail.
 *
 * NOTHING REPORTS THESE YET. Sentry was removed, and error logging/monitoring is
 * a deliberate follow-up — until it lands, the only trace an error leaves is the
 * `console.error` below and whatever the server logged. The user-facing copy
 * still says the team has been notified, on the understanding that a reporter is
 * coming; it is the one line to revisit if that changes.
 */
export default function NominateRouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[nominate] route error boundary", error);
  }, [error]);

  return (
    <div className={s.stepWrap}>
      <div className={s.stepCard} role="alert">
        <h2 className={s.stepTitle}>Something went wrong.</h2>
        <p className={s.stepSub}>Our team has been notified. Please try again.</p>
        <div className={s.stepActions}>
          <span aria-hidden="true" />
          <button type="button" className={s.btnPrimary} onClick={reset}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
