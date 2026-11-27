"use client";

import type { ReactNode } from "react";
import { ViewerView } from "@/app/_shared/islands/viewer/ViewerView";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { InboxSkeleton } from "./InboxSkeleton";

/**
 * The page's viewer region: its skeleton in the static shell, then the inbox once the view's one call answers,
 * proven with the fan's own token (read fresh). `load` is the page's Server Action, passed from the server page so
 * the inbox it renders is in the route's client manifest.
 */
export function InboxView({ load }: { load: (accessToken: string | null) => Promise<ReactNode> }) {
  return <ViewerView load={async () => load(await fanAccessToken())} fallback={<InboxSkeleton />} />;
}
