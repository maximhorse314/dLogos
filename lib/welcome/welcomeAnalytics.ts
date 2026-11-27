import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import type { WelcomeAct, WelcomeSource, WelcomeStage, WelcomeVariant } from "./welcomeLogic";

/**
 * The welcome modal's two events, kept apart from the modal itself so a page can fire them
 * while the modal's code loads lazily (it only renders for newcomers).
 *
 * One pair of events for every page that shows a welcome (nomination, podcast, speaker),
 * told apart by `page`, so a newcomer's first look is one series whatever page they landed on.
 */

export type WelcomePage = "nomination" | "podcast" | "speaker";

export type WelcomeActionId = WelcomeAct["id"] | "explore" | "dismiss";

/** The page's own ids: a podcast id on nomination and podcast pages, a profile id on speaker pages. */
function pageIds(props: { podcastId?: string; profileId?: string }) {
  return {
    ...(props.podcastId ? { podcast_id: props.podcastId } : {}),
    ...(props.profileId ? { profile_id: props.profileId } : {}),
  };
}

export function trackWelcomeView(props: {
  page?: WelcomePage;
  source: WelcomeSource;
  stage: WelcomeStage;
  variant: WelcomeVariant;
  podcastId?: string;
  profileId?: string;
  voteCount: number;
  /** Nomination pages only: a shared link that named its sender. */
  hasInviter?: boolean;
}) {
  captureEvent(ANALYTICS_EVENTS.nominations.welcomeView, {
    page: props.page ?? "nomination",
    source: props.source,
    stage: props.stage,
    variant: props.variant,
    ...pageIds(props),
    vote_count: props.voteCount,
    ...(props.hasInviter !== undefined ? { has_inviter: props.hasInviter } : {}),
  });
}

export function trackWelcomeAction(props: {
  page?: WelcomePage;
  action: WelcomeActionId;
  source: WelcomeSource;
  stage: WelcomeStage;
  variant: WelcomeVariant;
  podcastId?: string;
  profileId?: string;
}) {
  captureEvent(ANALYTICS_EVENTS.nominations.welcomeAction, {
    page: props.page ?? "nomination",
    action: props.action,
    source: props.source,
    stage: props.stage,
    variant: props.variant,
    ...pageIds(props),
  });
}
