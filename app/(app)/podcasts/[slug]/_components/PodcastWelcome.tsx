import { PageWelcomeHost } from "@/app/_shared/welcome/PageWelcomeHost";
import { dialog } from "./primitives/delegated";
import type { SectionProps } from "../_lib/sectionTypes";
import { liveData } from "../_lib/liveModel";

/**
 * A viewer hole: the first-visit welcome (`V3PodcastPage`, Brian 2026-09-28): once on the first podcast page a browser opens. It
 * streams in with the counts it states, the follow state and the activity, so the modal never opens on a
 * placeholder 0 (a failed count read is passed as unknown). Never for someone who follows the show (nor for an
 * admin — the host asks that client-side).
 */
export async function PodcastWelcome({ model }: SectionProps) {
  const { podcast } = model;
  const live = liveData(model);
  const [stats, favorited, activities] = await Promise.all([live.stats(), live.favorite(), live.activity()]);
  return (
    <PageWelcomeHost
      kind="podcast"
      podcastId={podcast.id}
      podcastName={podcast.name}
      podcastImageUrl={podcast.image_url ?? null}
      isInvolved={favorited}
      voteCount={stats.known.totalVotes ? stats.totalVotes : null}
      guestCount={stats.known.guestNominations ? stats.guestNominations : null}
      askedCount={stats.questionsCovered}
      askAvailable={model.visible("shape")}
      boardAvailable={model.visible("nominations")}
      activities={activities}
      nominateHref={model.nominateHref}
      shareAttrs={dialog("share", { context: JSON.stringify({ type: "podcast" }) })}
    />
  );
}
