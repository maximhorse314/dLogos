"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";

/**
 * Sends the fan to another step: a step that states "you have voted" with no vote on record
 * goes to the step that writes one. `signedOut` waits for the viewer: a signed-in fan's own
 * vote comes from the page's viewer action, which answers this slot instead.
 */
export function GoToStep({ href, signedOut = false }: { href: string; signedOut?: boolean }) {
  const router = useRouter();
  const { status } = useViewer();
  const go = !signedOut || status === "out";
  useEffect(() => {
    if (go) router.replace(href, { scroll: false });
  }, [go, href, router]);
  return null;
}
