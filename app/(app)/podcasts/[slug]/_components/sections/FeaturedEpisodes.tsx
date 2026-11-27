import { Suspense } from "react";
import type { Episode } from "@/interfaces/episode";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { EpisodeHero } from "@/app/_shared/sections/episode/EpisodeHero";
import { BreakdownGlance } from "@/app/_shared/sections/episode/BreakdownGlance";
import { episodeLabels, episodePath, type EpisodeHeroModel } from "@/app/_shared/sections/episode/model";
import { featuredEpisodeData } from "../../_lib/pageData";
import type { PodcastPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * "Featured Episode" — the admin's pick (`episodes.is_featured_on_pod`), else the
 * show's newest episode, whatever the layout says (page_config gives only its order,
 * title and subtitle). Presented with the episode page's own hero in its compact
 * density: the waveform plays here, the ↗ icon goes to the episode page. Under it,
 * the breakdown at a glance (`BreakdownGlance`): the chapters, whose times seek this
 * player, beside cards into the episode page's summary, takeaways and fact check.
 *
 * Content tier: the episode rows and their reads are the cached variants
 * (`featuredEpisodeData`), started by the page's preload the moment the featured
 * row lands (`preloadPodcastData`); only the viewer's saves are a hole.
 * No episode, no section.
 */

/** The section's id: timestamp clicks scroll the player back into view here. */
const SECTION_ID = "spotlight";

export async function FeaturedEpisodes({ model }: SectionProps) {
  const episodes = await model.data.featuredEpisodes();
  if (episodes.length === 0) return null;
  const picked = episodes.some((e) => e.is_featured_on_pod);
  return (
    <SectionShell
      title={model.titleFor("spotlight") ?? "Featured Episode"}
      subtitle={model.subtitleFor("spotlight") ?? (picked ? "The episode the host wants you to see" : "The show's latest episode")}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <div className="space-y-14">
        {episodes.map((episode) => (
          <FeaturedEpisode key={episode.id} model={model} episode={episode} />
        ))}
      </div>
    </SectionShell>
  );
}

function FeaturedEpisode({ model, episode }: { model: PodcastPageModel; episode: Episode }) {
  const { podcast } = model;
  const data = featuredEpisodeData(model, episode);
  const hero: EpisodeHeroModel = {
    podcast: { slug: podcast.slug, name: podcast.name, image_url: podcast.image_url ?? null },
    episode,
    data,
    ...episodeLabels(episode),
    momentSeconds: null,
  };
  const href = episodePath(podcast.slug, episode.slug);
  return (
    <article>
      <EpisodeHero model={hero} density="compact" episodeHref={href} anchorId={SECTION_ID} saveSurface="podcast_featured_episode" />
      <Suspense fallback={<Bone className="mt-8 h-40 w-full rounded-xl" />}>
        <Breakdown data={data} summary={episode.ai_summary ?? null} href={href} />
      </Suspense>
    </article>
  );
}

async function Breakdown({ data, summary, href }: { data: EpisodeHeroModel["data"]; summary: string | null; href: string }) {
  return <BreakdownGlance breakdown={await data.breakdown()} summary={summary} href={href} className="mt-8" />;
}
