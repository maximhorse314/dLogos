"use client";

import { startTransition, useEffect, useState, type ReactNode } from "react";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { loadHiddenNominationPreview } from "../../_lib/viewerActions";

/**
 * A hidden page for an admin or the show's manager: every render 404s it (no render reads the
 * session), so once the shell knows the viewer is signed in this asks the preview action, which
 * authorizes on its own and returns the page, and shows it in place of the 404.
 */
export function HiddenPreview({ children }: { children: ReactNode }) {
  const { status } = useViewer();
  const [page, setPage] = useState<ReactNode>(null);

  useEffect(() => {
    if (status !== "in") return;
    const [, , slug, , xHandle] = window.location.pathname.split("/");
    if (!slug || !xHandle) return;
    let cancelled = false;
    loadHiddenNominationPreview({ slug: decodeURIComponent(slug), xHandle: decodeURIComponent(xHandle) }).then(
      (node) => {
        if (!cancelled && node) startTransition(() => setPage(node));
      },
      (error) => console.error("[nomination] hidden preview failed", error),
    );
    return () => {
      cancelled = true;
    };
  }, [status]);

  return page ? <>{page}</> : <>{children}</>;
}
