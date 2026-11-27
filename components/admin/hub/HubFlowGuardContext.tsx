"use client";
// components/admin/hub/HubFlowGuardContext.tsx
//
// The Hub-native Seed/Manage sections (SeedSection, ManageSection) each port a
// closeBlocked-while-busy guard and a reload-on-close-after-save behavior from
// their original standalone modals (SeedingModal/ManageModal). Neither has a
// close button of its own anymore — they are rail sections, not dialogs — so
// both behaviors move up to the Hub's own close (the header X / Esc / outside
// click). This context is the aggregation point: any section reports its own
// busy/saved state, and AdminHubModal reads the combined result.
//
// Owned by the modal (like HubDraftContext) so it survives a tab switch away
// from either section — the whole point is that generating/saving keeps going
// and stays visible to the close guard even while another rail tab is active.
import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

interface BusyState {
  blocked: boolean;
  message?: string;
}

interface Ctx {
  closeBlocked: boolean;
  closeBlockedMessage: string | undefined;
  /** True once any section has saved successfully this session — the Hub's own
   *  close reloads instead of just dismissing, same as the modals did. */
  shouldReloadOnClose: boolean;
  reportBusy: (id: string, state: BusyState) => void;
  reportSaved: (id: string) => void;
}

const HubFlowGuardCtx = createContext<Ctx | null>(null);

export function HubFlowGuardProvider({ children }: { children: React.ReactNode }) {
  const [busyById, setBusyById] = useState<Record<string, BusyState>>({});
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());

  const reportBusy = useCallback((id: string, state: BusyState) => {
    setBusyById((prev) =>
      prev[id]?.blocked === state.blocked && prev[id]?.message === state.message
        ? prev
        : { ...prev, [id]: state },
    );
  }, []);

  const reportSaved = useCallback((id: string) => {
    setSavedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const blockedEntry = Object.values(busyById).find((b) => b.blocked);
  const value = useMemo<Ctx>(
    () => ({
      closeBlocked: !!blockedEntry,
      closeBlockedMessage: blockedEntry?.message,
      shouldReloadOnClose: savedIds.size > 0,
      reportBusy,
      reportSaved,
    }),
    [blockedEntry, savedIds, reportBusy, reportSaved],
  );

  return <HubFlowGuardCtx.Provider value={value}>{children}</HubFlowGuardCtx.Provider>;
}

export function useHubFlowGuard(): Ctx {
  const ctx = useContext(HubFlowGuardCtx);
  if (!ctx) throw new Error("useHubFlowGuard must be used inside HubFlowGuardProvider");
  return ctx;
}
