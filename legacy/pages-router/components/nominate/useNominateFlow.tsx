import { useCallback, useState } from "react";
import { NominateModal } from "@/components/nominate/NominateModalLazy";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import type { FlowEntry } from "@/prototypes/nominate/components/logic";
import { writeLocalPledge } from "@/lib/pledging/localPledge";

export interface UseNominateFlowResult {
  /**
   * Open the nominate flow as a modal, seeded with `config`. `entry` picks the
   * flow's entry point explicitly — pass it when the caller knows something
   * `config.intent` alone can't express (e.g. "voice" with a locked record
   * view). Omit it and `NominateModal` derives the entry from `config.intent`.
   */
  open: (config: EngageOpenConfig, entry?: FlowEntry) => void;
  close: () => void;
  /** Render this once anywhere in the caller's tree — it's a fixed overlay. */
  modal: React.ReactElement | null;
}

/**
 * A caller-local replacement for the old `useEngageGlobal()` / EngageProvider
 * context. Each caller owns its own modal instance instead of sharing one
 * mounted at the app root — the same pattern `useEngageQuickVote` already
 * used for card votes. No history-entry push and no restore-on-refresh: a fan
 * who reloads mid-flow gets a clean page rather than a modal popping back open.
 *
 * Sign-in is the exception, and it is not handled here. Email sign-in happens
 * in place and the open modal keeps its flow (the chrome holds its auth swap
 * while it is open, see `flowOpen.ts`). X/Google are full-page redirects: the
 * flow saves itself first (`pendingFlow.ts`) and the app-level
 * `PendingFlowResume` reopens it on the page it was saved from.
 */
export function useNominateFlow(): UseNominateFlowResult {
  const [state, setState] = useState<{ config: EngageOpenConfig; entry?: FlowEntry } | null>(null);

  const open = useCallback((config: EngageOpenConfig, entry?: FlowEntry) => {
    setState({ config, entry });
  }, []);

  const close = useCallback(() => setState(null), []);

  const modal = state ? (
    <NominateModal
      open
      onClose={close}
      config={state.config}
      entry={state.entry}
      /*
       * S7's local pledge mirror, threaded at every mount now instead of the
       * one shared provider mount — `writeLocalPledge` is a pure global side
       * effect (localStorage), not page-specific state, so every instance
       * wiring it the same way keeps the "you pledged $X" strip working
       * wherever a pledge can be opened from.
       */
      recordLocalPledge={(entry) =>
        writeLocalPledge(entry.podcastId, entry.nomineeProfileId, entry.amountCents)
      }
    />
  ) : null;

  return { open, close, modal };
}
