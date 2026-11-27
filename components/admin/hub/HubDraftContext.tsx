// components/admin/hub/HubDraftContext.tsx
"use client";
import React, { createContext, useContext, useMemo, useState } from "react";
import type { HubCardImage } from "./types";

/**
 * A card picked in Share Cards. `url` is what the composer previews (a browser
 * canvas blob, or an uploaded slot's public URL). `image` is set for a registry
 * card: the post asks the server to draw it (`composeShareCardAction`) rather
 * than sending the preview's bytes.
 */
export interface HubDraftCard { url: string; label: string; image?: HubCardImage }
interface Ctx { card: HubDraftCard | null; attachCard: (url: string, label: string, image?: HubCardImage) => void; clearCard: () => void }
const HubDraftCtx = createContext<Ctx | null>(null);

/** Cross-section state: a card picked in Share Cards travels to the Composer. Owned by the modal. */
export function HubDraftProvider({ children }: { children: React.ReactNode }) {
  const [card, setCard] = useState<HubDraftCard | null>(null);
  const value = useMemo<Ctx>(
    () => ({ card, attachCard: (url, label, image) => setCard({ url, label, image }), clearCard: () => setCard(null) }),
    [card],
  );
  return <HubDraftCtx.Provider value={value}>{children}</HubDraftCtx.Provider>;
}

export function useHubDraft(): Ctx {
  const ctx = useContext(HubDraftCtx);
  if (!ctx) throw new Error("useHubDraft must be used inside HubDraftProvider");
  return ctx;
}
