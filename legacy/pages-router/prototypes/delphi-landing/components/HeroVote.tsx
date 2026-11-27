import { useCallback, useMemo, useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/heroVote.module.css";
import { PairStage } from "@/prototypes/nominate/components/PairStage";
import { ensureProfile, toUserIdentity } from "@/prototypes/nominate/components/commit";
import type { Show, Speaker } from "@/prototypes/nominate/components/data";
import type { Side } from "@/prototypes/nominate/components/logic";
import type { TeaserPair } from "@/prototypes/nominate/components/SocketTeaser";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import type { Podcast } from "@/interfaces/podcast";
import { trackLandingCta } from "./analytics";
import { useTeaserNominations } from "@/hooks/queries/useTeaserNominations";
import { teaserVoteTarget, toTeaserPairs } from "@/prototypes/nominate/components/teaserData";

/**
 * The hero: the create-nomination flow's own vote step (two rails of
 * drifting speaker/show tiles either side of the sockets), reused whole
 * rather than rebuilt, so picking a pair is the first thing a visitor can do
 * here instead of something they read about first.
 *
 * The picker lives here, unlocked. Committing it does not: "Continue" hands
 * the finished pairing to the real nominate flow (the same modal every other
 * "Nominate a guest" CTA opens) as a locked "quick" entry — the pair is
 * already made, so the modal opens straight on Comment, where the vote is
 * actually written, instead of asking the fan to confirm the same choice a
 * second time.
 */
/**
 * `surface` says whose page this is. "landing" (the default) is the signed-out
 * homepage hero: the full stage, rails and headline, with its CTA clicks in the
 * landing funnel. "explore" is the mini stage under /explore's stats: just the
 * rotating pair with Vote now and Shuffle, no rails, and an empty socket opens
 * the full flow to pick in. Its clicks stay out of the landing funnel (the vote
 * itself is recorded where every vote is, in the vote chokepoint).
 */
export function HeroVote({ surface = "landing" }: { surface?: "landing" | "explore" } = {}) {
  const onLanding = surface === "landing";
  const [speaker, setSpeaker] = useState<Speaker | null>(null);
  const [show, setShow] = useState<Show | null>(null);
  const engage = useNominateFlow();
  // The grid's own vote door (QUICK_VOTE, written at the comment commit), so
  // voting on a real nomination from the hero is the same act as from a card.
  const quickVote = useEngageQuickVote();
  const triggerQuickVote = quickVote.trigger;

  /*
   * While both sockets are empty they rotate through well-known people on
   * their REAL nominations (constants/nominateTeaser.ts), each with a "Vote
   * now". Real rather than invented pairings because that button casts a vote:
   * a made-up pair would be a nomination nobody chose.
   */
  const { data: teaserNominations } = useTeaserNominations();
  const teaserPairs = useMemo(() => toTeaserPairs(teaserNominations), [teaserNominations]);

  const voteTeaser = useCallback(
    (pair: TeaserPair) => {
      const nomination = pair.nomination;
      if (!nomination) return;
      if (onLanding) {
        trackLandingCta("open_nomination", "hero", "engage_modal", {
          intent: "vote",
          hero_element: "socket_teaser",
          nominee_x_handle: nomination.speaker.handle,
          podcast_slug: nomination.show.slug,
          vote_count: nomination.votes,
        });
      }
      triggerQuickVote(teaserVoteTarget(nomination));
    },
    [triggerQuickVote, onLanding]
  );
  const teaser = useMemo(
    () => (teaserPairs.length > 0 ? { pairs: teaserPairs, onVote: voteTeaser } : undefined),
    [teaserPairs, voteTeaser]
  );

  const clear = useCallback((side: Side) => {
    if (side === "speaker") setSpeaker(null);
    else setShow(null);
  }, []);

  const continueToFlow = useCallback(() => {
    if (!speaker || !show) return;
    const pickedSpeaker = speaker;
    const pickedShow = show;
    void (async () => {
      if (onLanding) trackLandingCta("start_nomination", "hero", "engage_modal");
      /*
       * A web-search pick has no canonical profile yet — mint it now, the
       * same moment the flow's own comment-step commit would (commit.ts).
       * Everyone else's speaker passes through untouched.
       */
      const resolved = pickedSpeaker.web ? await ensureProfile(pickedSpeaker) : null;
      const finalSpeaker = resolved?.ok ? resolved.speaker : pickedSpeaker;
      const identity = toUserIdentity(finalSpeaker);
      /*
       * image_url travels with the show: the flow rebuilds its Show from this
       * object, and a show without artwork mints a share card with an initials
       * plate that then sticks (BLD-2494).
       */
      const podcast: Podcast | null = pickedShow.id
        ? ({
            id: pickedShow.id,
            name: pickedShow.name,
            slug: pickedShow.slug,
            image_url: pickedShow.imageUrl || undefined,
          } as Podcast)
        : null;

      engage.open(
        {
          intent: ENGAGE_INTENTS.START_CAMPAIGN,
          initialSpeaker: identity,
          initialPodcast: podcast,
          deferAuthUntilSubmit: true,
        },
        // Locked, straight to Comment: the pair is already made, so the
        // modal's own pair stage would only ask the fan to remake it.
        { kind: "quick" },
      );
    })();
  }, [speaker, show, engage, onLanding]);

  // Mini stage only: no rails to pick from, so an empty socket opens the flow.
  const mini = useMemo(
    () =>
      onLanding
        ? undefined
        : {
            onOpenPicker: () =>
              engage.open({ intent: ENGAGE_INTENTS.START_CAMPAIGN, deferAuthUntilSubmit: true }),
          },
    [onLanding, engage]
  );

  return (
    <section className={onLanding ? s.wrap : s.wrapInline} aria-label="Start a nomination" data-nominate-root>
      <PairStage
        speaker={speaker}
        show={show}
        onPickSpeaker={setSpeaker}
        onPickShow={setShow}
        onClear={clear}
        onContinue={continueToFlow}
        heroRails
        teaser={teaser}
        mini={mini}
        analyticsSurface={onLanding ? "landing_hero" : "explore_hero"}
      />
      {engage.modal}
      {quickVote.modal}
    </section>
  );
}
