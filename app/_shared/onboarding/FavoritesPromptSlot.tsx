"use client";

import dynamic from "next/dynamic";
import { useAuthState } from "@/hooks/useAuthState";
import type { FavoritesPromptSurface } from "./promptRules";

// Only a signed-in fan can be shown it, so only they download it; never in the page's first-load JS.
const FavoritesPrompt = dynamic(() => import("./FavoritesPrompt").then((m) => m.FavoritesPrompt), {
  ssr: false,
  loading: () => null,
});

/** Where a page puts the "pick your favorites" prompt (`./FavoritesPrompt`): nothing for a signed-out visitor. */
export function FavoritesPromptSlot({ surface }: { surface: FavoritesPromptSurface }) {
  const { userSignedIn } = useAuthState();
  return userSignedIn ? <FavoritesPrompt surface={surface} /> : null;
}
