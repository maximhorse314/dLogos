import { connection } from "next/server";
import { speakerSectionSubtitleOverride, speakerSectionTitleOverride } from "@/lib/profile/sections";
import { subtitleOr } from "@/lib/pageLayout/sectionManifest";
import { speakerSpinCopy, speakerSwipeCopy } from "@/lib/play/playCopy";
import type { V3Activity } from "@/lib/podcast/v3Types";
import type { KOLActivity, UserIdentity } from "@/interfaces/petition";
import { USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE, USER_ACTIVITY_TYPE_SPEAKER_FAVORITE } from "@/constants";
import { generateDisplayName, getAvatarImageUrl } from "@/utils/utils";
import { SECTION_CONTAINER } from "@/app/_shared/primitives/SectionFrame";
import { LiveBand } from "@/app/_shared/sections/play/LiveBand";
import { PageSpin } from "@/app/_shared/sections/play/PageSpin";
import { PageSwipe } from "@/app/_shared/sections/play/PageSwipe";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * This person's play modules, each a layout region an admin shows, hides and moves (`KOLProfileView`'s
 * `activity_chiron`, `spin` and `swipe` regions): Kairon (their live band), their Spin (the person held, shows
 * spinning) and their Swipe (the board's shows, one at a time). By default Kairon and Spin open the page and the
 * Swipe follows the board. On their own cards, so no divider, and only bottom padding: the region above supplies
 * the space.
 */

/** Kairon: votes for this person and favourites of them on the lit band. A hole: the band states
 *  each chip's age, so it renders per request (`connection()`), from the cached feed whose
 *  emptiness the registry already checked. */
export async function KaironSection({ model }: SectionProps) {
  await connection();
  const items = toTickerItems((await model.data.speakerActivity()).feed, model.profile.first_name);
  if (items.length === 0) return null;
  return (
    <div className="pb-4">
      <div className={SECTION_CONTAINER}>
        <LiveBand
          activities={items}
          speed={28}
          disablePopover
          hideVoteTarget
          allActivity={model.visible("activity") ? { href: "#activity" } : undefined}
        />
      </div>
    </div>
  );
}

/** The speaker's Spin, from the page's play statement (started in the first wave). */
export async function SpinSection({ model }: SectionProps) {
  const { profile } = model;
  const copy = speakerSpinCopy(model.displayName);
  const { spin } = await model.data.play();
  return (
    <div className="pb-6 sm:pb-8">
      <div className={SECTION_CONTAINER}>
        <PageSpin
          scope={{ kind: "speaker", id: profile.id }}
          pool={spin}
          pinned={{ name: model.displayName, imageUrl: getAvatarImageUrl(profile.image_url) || null }}
          surface="speaker_page"
          title={speakerSectionTitleOverride(profile.page_config?.sections, "spin") ?? copy.title}
          subtitle={subtitleOr(speakerSectionSubtitleOverride(profile.page_config?.sections, "spin"), copy.subtitle)}
        />
      </div>
    </div>
  );
}

/** The Swipe section's title: the admin's, else the copy (the section and the skeleton fit read it). */
export function swipeTitleOf(model: SectionProps["model"]): string {
  return speakerSectionTitleOverride(model.profile.page_config?.sections, "swipe") ?? speakerSwipeCopy(model.displayName).title;
}

/** The speaker's Swipe deck, from the page's play statement (started in the first wave). */
export async function SwipeSection({ model }: SectionProps) {
  const { profile } = model;
  const copy = speakerSwipeCopy(model.displayName);
  const { swipe } = await model.data.play();
  return (
    <div className="pb-6 sm:pb-10">
      <div className={SECTION_CONTAINER}>
        <PageSwipe
          scope={{ nomineeProfileId: profile.id }}
          data={swipe}
          surface="speaker_page"
          title={swipeTitleOf(model)}
          subtitle={subtitleOr(speakerSectionSubtitleOverride(profile.page_config?.sections, "swipe"), copy.subtitle)}
        />
      </div>
    </div>
  );
}

// ─── Activity ticker ─────────────────────────────────────────────────────────

function actorOf(activity: KOLActivity): UserIdentity | undefined {
  if (activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE) return (activity as { voter?: UserIdentity }).voter;
  if (activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE) return (activity as { fan?: UserIdentity }).fan;
  return undefined;
}

/** `KOLProfileView`'s `heroActivityItems`: the first 16 rows as the live band's chips. */
function toTickerItems(feed: KOLActivity[], firstName: string | null): V3Activity[] {
  return feed.slice(0, 16).map((activity) => {
    const actor = actorOf(activity);
    const description =
      activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE ? (activity as { podcast_name?: string }).podcast_name ?? "" : "";
    const named = actor ? generateDisplayName(actor) : "";
    return {
      id: activity.activity_id,
      type: activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE ? "vote" : "share",
      // A fan with no name on record reads as "A fan", never "Unknown" or "Someone" on the live band.
      actor: { name: named && named !== "Unknown" ? named : "A fan", handle: actor?.x_handle || "", avatar: actor?.image_url || "" },
      target: description || firstName || "this speaker",
      detail: description,
      // The raw timestamp: the chip formats it itself and the band reads its age. A "Sep 12" string parses as
      // the year 2001, which is how the ticker used to read "25 years ago".
      createdAt: activity.activity_timestamp,
    };
  });
}
