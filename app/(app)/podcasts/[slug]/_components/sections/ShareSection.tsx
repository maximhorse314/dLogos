import type { PodcastShareSubject } from "@/lib/share/pageShareLogic";
import { PageShareSection } from "@/app/_shared/sections/share/PageShareSection";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * "Share this podcast" — this page's binding of the shared share section
 * (`PageShareSection` for a podcast subject), with its heading overrides.
 */
export function ShareSection({ model }: SectionProps) {
  const { podcast } = model;
  const subject: PodcastShareSubject = {
    kind: "podcast",
    podcastId: podcast.id,
    slug: podcast.slug,
    name: podcast.name,
    imageUrl: podcast.image_url,
    hostXHandle: podcast.hosts?.[0]?.x_handle ?? null,
  };
  return (
    <PageShareSection
      subject={subject}
      origin={model.origin}
      title={model.titleFor("share")}
      subtitle={model.subtitleFor("share")}
    />
  );
}
