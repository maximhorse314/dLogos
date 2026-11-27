import { useCallback } from "react";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

interface ShareTarget {
  speaker: UserIdentity;
  podcast: Podcast;
  /** The sharer's nomination invite code (signature.invite_code). Threaded
   *  into the rally step so share links carry ?ref= and the booster's
   *  BOOSTED card (keyed by this code) can render. */
  inviteCode?: string;
}

interface UseEngageShareResult {
  // Wire this to the caller's share trigger (e.g. a Share button on a row).
  trigger: (target: ShareTarget) => void;
}

/**
 * Share-only entry into the nominate flow: opens directly at the rally step,
 * single-step, for a nomination that already exists.
 *
 * Takes the caller's own `open` (from `useNominateFlow`) rather than reaching
 * into a shared context — the legacy EngageProvider this used to route
 * through is gone, along with its localStorage persistence.
 */
export function useEngageShare(open: (config: EngageOpenConfig) => void): UseEngageShareResult {
  const trigger = useCallback(
    (target: ShareTarget) => {
      const xHandle =
        target.speaker.x_handle?.replace(/^@/, "").toLowerCase() ?? "unknown";
      const podcastId = target.podcast.id ?? "unknown";
      open({
        intent: ENGAGE_INTENTS.SHARE_NOMINATION,
        context: `${podcastId}:${xHandle}`,
        startStep: "rally",
        singleStep: true,
        initialSpeaker: target.speaker,
        initialPodcast: target.podcast,
        inviteCode: target.inviteCode,
      });
    },
    [open],
  );

  return { trigger };
}
