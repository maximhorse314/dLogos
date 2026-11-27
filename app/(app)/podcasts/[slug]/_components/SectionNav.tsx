import { NavStar, SectionNavBody } from "@/app/_shared/sections/sectionNav/SectionNav";
import { AdminHub } from "@/app/_shared/islands/AdminHub";
import { podcastHubEntity } from "@/lib/adminHub/pageEntity";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { action, dialog } from "./primitives/delegated";
import { sidebarFavorite } from "@/app/_shared/primitives/delegated";
import { imageUrlOr } from "@/lib/images/renderable";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { liveData } from "../_lib/liveModel";
import type { SectionProps } from "../_lib/sectionTypes";

/**
 * The podcast page's binding of the shared section nav (`V3SectionNav` as `V3PodcastPage`
 * mounts it). Three tiers: the frame (sticky bar, Back to Podcasts, progress line) is static in
 * `page.tsx` (`SectionNavFrame`); the pills, share and the Admin Hub island are entity tier, from
 * the page model (this body); the favourite star is a viewer slot (the unfilled star until the
 * viewer hole streams). The Admin Hub decides for itself, after hydration, whether to show.
 */
export function PodcastNavBody({ model }: SectionProps) {
  return (
    <SectionNavBody
      {...skeletonTarget("nav")}
      pills={[{ id: "hero", label: "Overview" }, ...model.navSections]}
      star={
        <ViewerSlot id="star">
          <PodcastStar model={model} favorited={false} />
        </ViewerSlot>
      }
      shareAttrs={dialog("share", { context: JSON.stringify({ type: "podcast" }) })}
      shareLabel="Share podcast"
      admin={
        <AdminHub
          entity={podcastHubEntity({
            id: model.podcast.id,
            slug: model.podcast.slug,
            name: model.podcast.name,
            imageUrl: model.podcast.image_url,
          })}
        />
      }
    />
  );
}

function PodcastStar({ model, favorited }: SectionProps & { favorited: boolean }) {
  const { podcast } = model;
  const attrs = {
    ...action("podcast-favorite", { podcastId: podcast.id, podcastName: podcast.name, favorited: String(favorited) }),
    // The sidebar row as its own read draws it (`lib/viewer/favorites.ts` `loadPodcasts`); the live numbers come with the reconcile.
    ...sidebarFavorite({
      favorited: !favorited,
      type: "podcasts",
      href: `/podcasts/${podcast.slug}`,
      item: { id: podcast.id, name: podcast.name || "Untitled Podcast", logo: imageUrlOr(podcast.image_url, "") ?? "", creator: podcast.host || "Podcast" },
    }),
  };
  return <NavStar attrs={attrs} favorited={favorited} label="Favorite podcast" unlabel="Unfavorite podcast" />;
}

/** The viewer's star (a viewer hole). */
export async function ViewerPodcastStar({ model }: SectionProps) {
  return <PodcastStar model={model} favorited={await liveData(model).favorite()} />;
}
