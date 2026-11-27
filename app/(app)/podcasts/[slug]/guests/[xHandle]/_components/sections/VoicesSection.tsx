import { VoicesSection as SharedVoicesSection, isValidVoicesSubject, type VoicesDisplay, type VoicesSubject } from "@/app/_shared/sections/voices";
import { loadNominationVoices } from "../../_lib/loaders/sectionPages";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { swapTarget, type SwapView } from "../../_lib/swapView";
import { loadVoicesBody } from "../../_lib/sectionActions";
import type { NominationPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { dialog } from "../primitives/delegated";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { platformOf } from "@/app/_shared/sections/voices/state";
import { tweetIdOf } from "@/app/_shared/sections/voices/load";
import type { VoiceFitCard, VoicesFit } from "../../_lib/skeletonFit";

/**
 * "What People Are Saying" — this page's binding of the shared embedded-media
 * section (`app/_shared/sections/voices`, the Community Highlights markup) to
 * the nomination: `show_on_nomination` rows for the pair, this page's titles,
 * frame and page size, and its own swap action (one statement with the pair's gate,
 * `readVoicesSwap`).
 *
 * Like the original, the filter row offers every platform from the start as
 * its brand mark, and an empty list (the section, or one platform) is a dashed
 * box with a "+" (`filters: "every"`). "Submit Highlight" and the "+" open the
 * shared submit dialog through `ActionHost` (sign-in first when signed out).
 *
 * Deviation from the Pages route's `NominationEmbeddedMediaSection`, by
 * decision (podcast migration, 2026-09): one section implementation for every
 * page, so the Top/Recent sort and the dLogos tab are gone.
 */

const DEFAULT_TITLE = "What People Are Saying";
const DEFAULT_SUBTITLE = "Voices already speaking out in support of this conversation.";
const FRAME = "pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 scroll-mt-[160px]";

/** The subject's primitives — identical on the page and in the action (`voicesSwapSubject`). */
export function voicesSubject(model: NominationPageModel): VoicesSubject {
  // By the route's slugs: the read starts with the page's first wave (`startPageReads`), not after core.
  return { surface: "nomination", podcastId: null, profileId: null, pair: { podcastSlug: model.routeParams.slug, nomineeSlug: model.routeParams.xHandle } };
}

/** `voicesSubject` from a swap's view (the bound ids and handle). */
export function voicesSwapSubject(view: SwapView): VoicesSubject {
  return { surface: "nomination", podcastId: view.ids.podcastId, profileId: view.ids.nomineeProfileId, pair: null };
}

export const VOICES_PAGE_SIZE = NOMINATION_PAGE_LIMITS.embeddedMedia;

/** Submit Highlight: the page's dialog (`ActionHost` signs a visitor in first). */
const SUBMIT_ATTRS = dialog("submit-highlight");

/** The filter row and empty states — identical on the page and in the swap action. */
export const VOICES_DISPLAY: VoicesDisplay = {
  filters: "every",
  addAttrs: SUBMIT_ATTRS,
  emptyMessage: "No voices yet. Submit a tweet, video, or post to be the first.",
};

export async function VoicesSection({ model }: SectionProps) {
  const subject = voicesSubject(model);
  // Every pair the core resolves has both ids (the nominee's slug is a profile's).
  const target = swapTarget(model);
  if (!isValidVoicesSubject(subject) || !target) return null;
  // Page 1 comes with the page's other section pages (one statement, `loaders/sectionPages.ts`).
  const data = await loadNominationVoices(model.routeParams.slug, model.routeParams.xHandle);

  return (
    <SharedVoicesSection
      subject={subject}
      url={model}
      sectionId="voices"
      anchorId="why"
      title={model.titleFor("voices") ?? DEFAULT_TITLE}
      subtitle={model.subtitleFor("voices") ?? DEFAULT_SUBTITLE}
      submitAttrs={SUBMIT_ATTRS}
      pageSize={VOICES_PAGE_SIZE}
      frameClassName={FRAME}
      display={VOICES_DISPLAY}
      action={loadVoicesBody.bind(null, target)}
      logPage="nomination"
      cached
      data={data}
    />
  );
}

/**
 * What sets the section's height, for the skeleton fit (`_lib/skeletonFit.ts` `voicesBody`): its
 * heading and page one's cards as `VoicesBody` lays them out on "All" (media with a platform first,
 * then the unrecognised media and the links that fill the page), from the same cached read.
 */
export async function voicesFitOf(model: NominationPageModel): Promise<VoicesFit | null> {
  const subject = voicesSubject(model);
  if (!isValidVoicesSubject(subject) || !swapTarget(model)) return null;
  const { media, links } = await loadNominationVoices(model.routeParams.slug, model.routeParams.xHandle);
  const shown = VOICES_PAGE_SIZE;
  const card = (row: PodcastEmbeddedMedia): VoiceFitCard => {
    const comment = row.description || null;
    const platform = platformOf(row);
    if (platform === "youtube" || platform === "video") return { kind: platform, comment };
    if (platform === "reddit") return { kind: "reddit", comment, title: media.reddit[row.asset_url]?.title || row.description || "View post on Reddit" };
    if (platform === "twitter") {
      const id = tweetIdOf(row.asset_url);
      const tweet = id ? media.tweets[id] : undefined;
      if (!tweet) return { kind: "missing", comment };
      const first = tweet.mediaDetails?.[0];
      const ratio = first?.original_info?.width ? first.original_info.height / first.original_info.width : first ? 9 / 16 : null;
      // The text without the trailing t.co link of its media (react-tweet drops it).
      const text = (tweet.text ?? "").replace(/\s*https:\/\/t\.co\/\w+$/, "");
      return { kind: "tweet", comment, text, media: ratio, quoted: !!tweet.quoted_tweet };
    }
    return { kind: "embed", comment };
  };
  const embeds = media.rows.filter((r) => platformOf(r) !== null);
  const unrecognised = media.rows.filter((r) => platformOf(r) === null);
  const linkRows = [...unrecognised, ...links.rows.slice(0, Math.max(0, shown - media.total))];
  return {
    title: model.titleFor("voices") ?? DEFAULT_TITLE,
    subtitle: model.subtitleFor("voices") ?? DEFAULT_SUBTITLE,
    cards: [...embeds.map(card), ...linkRows.map((r): VoiceFitCard => ({ kind: "link", description: r.description ?? null }))],
    hasMore: media.total + links.total > shown,
    emptyMessage: VOICES_DISPLAY.emptyMessage ?? "",
  };
}
