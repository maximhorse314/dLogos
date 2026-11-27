import { generateDisplayName } from "@/utils/utils";
import { getPodcastShareTag } from "@/lib/share/shareMessageUtils";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShareButtonGrid } from "@/app/_shared/sections/share/ShareButtons";
import type { ShareSpec } from "../primitives/delegated";
import type { EntitySectionProps } from "../../_lib/sectionTypes";
import { NominationShareCarousel } from "../islands/NominationShareCarousel";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * "Share this nomination": the nomination's stored share cards and the admin's uploaded slides
 * (`NominationShareCarousel`: a card is asked of the server when it is wanted and shows a
 * skeleton until it is in storage), beside the platform grid (`ShareButtonGrid`, delegated
 * `share(...)` buttons over the same chokepoint). The cards are addressed by the podcast's and the
 * nominee's slugs (never the handle), so an X-less nominee has them too; the link is the page's
 * own (its og:image is the default card).
 */

export async function ShareSection({ model }: EntitySectionProps) {
  const { podcast, nominee } = model.core;
  const title = model.titleFor("share") ?? "Share this nomination";
  const customSubtitle = model.subtitleFor("share");

  const speakerHandle = nominee?.x_handle?.replace(/^@/, "") ?? "";
  const speakerName = generateDisplayName(nominee ?? undefined) || speakerHandle || "this guest";
  const voteCount = model.core.signatureCount;
  // Share images are addressed by slugs only (an X-less nominee has them too); the link prefers the slug URL.
  const nomineeSlug = nominee?.slug?.toLowerCase() || null;
  const urlIdentity = (nomineeSlug || speakerHandle).toLowerCase();

  const shareUrl =
    podcast?.slug && urlIdentity
      ? `${model.origin}/podcasts/${podcast.slug}/guests/${urlIdentity}`
      : podcast?.slug
        ? `${model.origin}/podcasts/${podcast.slug}`
        : model.origin;

  const speakerTag = speakerHandle ? `@${speakerHandle}` : speakerName;
  const podcastTag = podcast ? getPodcastShareTag(podcast) : "this podcast";
  const spec: ShareSpec = {
    url: shareUrl,
    text: `Help make this happen: ${speakerTag} on ${podcastTag}. Vote via @dLogosxyz`,
    surface: "page",
    target: {
      kind: "guest",
      podcastId: podcast?.id ?? "unknown",
      nomineeSlug: nominee?.slug ?? undefined,
      nomineeXHandle: nominee?.x_handle ?? (speakerHandle ? `@${speakerHandle}` : "@unknown"),
      podcastName: podcast?.name ?? undefined,
      podcastSlug: podcast?.slug ?? undefined,
      nomineeProfileId: nominee?.id ?? undefined,
      nomineeName: speakerName,
      voteCount,
    },
  };

  return (
    <SectionShell
      title={title}
      // The original always mounts the subtitle wrapper (its child renders
      // nothing when there's no custom subtitle), so the empty mt-1.5 box stays.
      subtitle={customSubtitle || undefined}
    >
      <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-12 pt-2">
        {nomineeSlug && podcast?.slug && (
          <div className="w-full md:max-w-[420px] md:flex-shrink-0">
            <NominationShareCarousel
              podcast={podcast.slug}
              person={nomineeSlug}
              guestName={speakerName}
              podcastName={podcast.name ?? "this podcast"}
              customSlides={((model.core.shareTemplates ?? []) as { slot: number; image_url: string }[])
                .map((c) => ({ slot: c.slot, imageUrl: imageUrlOr(c.image_url, "") }))
                .filter((c) => c.imageUrl)}
              fileStem={`dlogos-${nomineeSlug.replace(/[^a-z0-9_-]+/g, "-")}`}
            />
          </div>
        )}

        <div className="flex-1 flex justify-center">
          <ShareButtonGrid spec={spec} />
        </div>
      </div>
    </SectionShell>
  );
}
