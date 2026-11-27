import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { ENGAGE_INTENTS, type EngageIntent, type EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

// Hash values the guest/podcast page treats as a deep link into the nominate
// flow. Was keyed on the legacy modal's step-registry ids; now just the flow
// entry names, kept local since nothing else needs them.
type HashStep = "vote" | "comment" | "rally" | "pledge" | "boost";

const HASH_TO_INTENT: Partial<Record<HashStep, EngageIntent>> = {
  vote: ENGAGE_INTENTS.START_CAMPAIGN,
  comment: ENGAGE_INTENTS.ADD_VOICE,
  rally: ENGAGE_INTENTS.SHARE_NOMINATION,
  // AR-2: #pledge opens the pledge takeover at its first step, the same way #comment and
  // #rally open theirs. It is a link a fan can be sent, so it has to land on the flow
  // itself rather than on a page they then have to find a control on.
  pledge: ENGAGE_INTENTS.PLEDGE,
  // #boost, same contract as #pledge: a link a fan can be sent that lands on
  // the takeover itself. No availability gate — boost has no hostname flag.
  boost: ENGAGE_INTENTS.BOOST,
};

/**
 * Which hashes are claims about a NOMINATION rather than about a show.
 *
 * Keyed on the INTENT rather than on the hash, because that is where the requirement
 * comes from: a comment, a rally and a pledge are each about one (show, guest) pairing,
 * so `canHandleEngageConfig` refuses all three without a pair and a hash that arrives
 * without a nominee is consumed and dropped rather than opening a dialog with an empty
 * socket. #vote is the exception, because starting a nomination is the one journey where
 * the pair is not known yet.
 *
 * It matters beyond the guest page: `V3PodcastPage` calls this hook with a podcast and NO
 * nominee, so #pledge on a show page must not open a pledge dialog with nothing to
 * pledge to.
 */
const NOMINEE_REQUIRED_INTENTS: ReadonlySet<EngageIntent> = new Set([
  ENGAGE_INTENTS.ADD_VOICE,
  ENGAGE_INTENTS.SHARE_NOMINATION,
  ENGAGE_INTENTS.PLEDGE,
  ENGAGE_INTENTS.BOOST,
]);

export interface UseEngageHashTriggerOptions {
  enabled: boolean;
  podcast: Podcast | null;
  nominee?: UserIdentity | null;
  /** The caller's own `open` (from `useNominateFlow`) — this hook no longer
   *  reaches into a shared context to fire it. */
  open: (config: EngageOpenConfig) => void;
}

export function useEngageHashTrigger(opts: UseEngageHashTriggerOptions): void {
  const router = useRouter();
  const firedRef = useRef(false);

  /*
   * #pledge is a link a fan can be SENT, so it is the one pledging affordance that does
   * not depend on a control being rendered. It follows the same gate as every control
   * (`lib/pledging/pledgingUi`): with pledging off the hash is consumed and dropped, so
   * the page opens normally at the top with a clean URL rather than into a takeover.
   *
   * `decided` is what keeps that honest. The pledging read answers false until the
   * hostname is known (the hydration rule), and acting on that first pass would eat
   * #pledge on testnet too — so a pledge hash waits one render for a real answer.
   */
  const pledgingUi = usePledgingUiEnabled();
  const [decided, setDecided] = useState(false);
  useEffect(() => setDecided(true), []);

  useEffect(() => {
    if (firedRef.current) return;
    if (!opts.enabled) return;
    if (typeof window === "undefined") return;

    const raw = window.location.hash.slice(1);
    if (!raw) return;
    const stepId = raw as HashStep;
    const intent = HASH_TO_INTENT[stepId];
    if (!intent) return;

    if (intent === ENGAGE_INTENTS.PLEDGE) {
      if (!decided) return;
      if (!pledgingUi) {
        firedRef.current = true;
        const cleanPath = router.asPath.split("#")[0];
        void router.replace(cleanPath, undefined, { shallow: true });
        return;
      }
    }

    if (!opts.podcast) return;
    if (NOMINEE_REQUIRED_INTENTS.has(intent) && !opts.nominee) {
      firedRef.current = true;
      const cleanPath = router.asPath.split("#")[0];
      void router.replace(cleanPath, undefined, { shallow: true });
      return;
    }

    firedRef.current = true;

    const cleanPath = router.asPath.split("#")[0];
    void router.replace(cleanPath, undefined, { shallow: true });

    const handle = opts.nominee?.x_handle?.replace(/^@/, "").toLowerCase();
    const podcastId = opts.podcast.id;
    const context = podcastId && handle ? `${podcastId}:${handle}` : undefined;

    opts.open({
      intent,
      context,
      startStep: stepId,
      initialPodcast: opts.podcast,
      initialSpeaker: opts.nominee ?? null,
    });
  }, [opts.enabled, opts.podcast, opts.nominee, opts.open, router, decided, pledgingUi]);
}
