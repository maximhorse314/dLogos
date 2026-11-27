import type { V3Activity } from "@/lib/podcast/v3Types";
import { USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE } from "@/constants";
import { EMPTY_SPEAKER_STATS } from "../../_lib/speakerBoard";
import { generateDisplayName, getAvatarImageUrl } from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import { PageWelcomeHost } from "@/app/_shared/welcome/PageWelcomeHost";
import { dialog } from "../primitives/delegated";
import type { SectionProps } from "../../_lib/sectionTypes";
import { liveData } from "../../_lib/liveModel";

/**
 * The first-visit welcome (`KOLProfileView`, Brian 2026-09-28): once on the first speaker page a browser opens.
 * It waits for the stats, the activity, the topic campaigns and the follow state, so the modal never opens on a
 * placeholder 0 (a failed stats read is passed as unknown). A viewer hole with no output until it decides. Never for an admin, a follower or the speaker themself.
 */
export async function SpeakerWelcome({ model }: SectionProps) {
  const { profile } = model;
  const live = liveData(model);
  const [stats, { feed }, campaigns, favorited, isOwner] = await Promise.all([
    live.stats(),
    model.data.speakerActivity(),
    model.visible("topics") ? model.data.campaigns() : Promise.resolve([]),
    live.favorited(),
    live.isOwner(),
  ]);
  const known = stats !== EMPTY_SPEAKER_STATS;
  // Votes only, dated by the raw timestamp.
  const activities: V3Activity[] = feed
    .filter((a) => a.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE)
    .map((a) => {
      const actor = (a as { voter?: UserIdentity }).voter;
      return {
        id: a.activity_id,
        type: "vote" as const,
        actor: { name: actor ? generateDisplayName(actor) : "Someone", handle: actor?.x_handle || "", avatar: actor?.image_url || "" },
        createdAt: a.activity_timestamp ?? "",
      };
    });
  return (
    <PageWelcomeHost
      kind="speaker"
      profileId={profile.id}
      speakerName={model.displayName}
      speakerFirstName={profile.first_name || ""}
      speakerImageUrl={getAvatarImageUrl(profile.image_url) || null}
      isInvolved={favorited || isOwner}
      voteCount={known ? stats.total_signatures : null}
      showCount={known ? stats.active_nominations : null}
      fanCount={known ? stats.fan_count : null}
      askAvailable={!!model.xHandle && campaigns.length > 0 && model.visible("topics")}
      boardAvailable={model.visible("nominations")}
      activities={activities}
      voteHref={model.voteHref}
      shareAttrs={dialog("share", { kind: "speaker" })}
    />
  );
}
