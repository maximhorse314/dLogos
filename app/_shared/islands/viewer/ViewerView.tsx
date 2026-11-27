"use client";

import { startTransition, useEffect, useState, type ReactNode } from "react";
import { VIEWER_REFRESH_EVENT } from "@/app/_shared/lib/viewer/refresh";
import { StatusMessage } from "@/app/_shared/primitives/StatusMessage";

/**
 * A viewer page's content (`/home`, `/notifications`, a manager's view): the page's static shell
 * holds this skeleton; after hydration `load` (the page's Server Action, which reads the session
 * and authorizes on its own) returns the content, rendered on the server. Read again after a
 * write (`refreshViewer`).
 */
export function ViewerView({ load, fallback }: { load: () => Promise<ReactNode>; fallback: ReactNode }) {
  const [content, setContent] = useState<{ node: ReactNode } | "failed" | null>(null);

  useEffect(() => {
    let latest = 0;
    let disposed = false;
    const run = () => {
      const call = ++latest;
      load().then(
        (node) => {
          if (!disposed && call === latest) startTransition(() => setContent({ node }));
        },
        (error) => {
          // The action redirected (a signed-out visitor): the router is already navigating.
          if (String((error as { digest?: unknown })?.digest ?? "").startsWith("NEXT_REDIRECT")) return;
          console.error("[viewer] view failed", error);
          if (!disposed && call === latest) setContent((current) => current ?? "failed");
        },
      );
    };
    run();
    window.addEventListener(VIEWER_REFRESH_EVENT, run);
    return () => {
      disposed = true;
      window.removeEventListener(VIEWER_REFRESH_EVENT, run);
    };
  }, [load]);

  if (content === "failed") return <StatusMessage title="Something went wrong" body="We couldn't load this page. Please reload to try again." />;
  return content ? <>{content.node}</> : <>{fallback}</>;
}
