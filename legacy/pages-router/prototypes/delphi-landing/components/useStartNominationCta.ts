import { useCallback } from "react";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { trackLandingCta, type LandingSurface } from "./analytics";

/**
 * "Start a nomination" CTAs open the real nominate flow (the same
 * create-a-nomination flow PodcastsBrowse/SpeakersBrowse's "Nominate a
 * guest" buttons use) instead of linking to /explore.
 *
 * Mounts its own modal locally — the caller must render the returned
 * `modal` once. There is no shared provider to lean on any more.
 */
export function useStartNominationCta(surface: LandingSurface) {
  const engage = useNominateFlow();
  const trigger = useCallback(() => {
    trackLandingCta("start_nomination", surface, "engage_modal");
    engage.open({ intent: ENGAGE_INTENTS.START_CAMPAIGN, deferAuthUntilSubmit: true });
  }, [engage, surface]);
  return { trigger, modal: engage.modal };
}
