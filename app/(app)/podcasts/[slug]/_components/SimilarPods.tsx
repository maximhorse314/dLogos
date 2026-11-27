import { Suspense } from "react";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { ArrowRight, ThumbsUp, Users } from "lucide-react";
import type { SimilarPod } from "@/interfaces/podcast";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { wellFormed } from "@/app/_shared/lib/text";
import type { SimilarPodFacts } from "../_lib/loaders/bundles";
import type { PodcastPageModel } from "../_lib/pageModel";
import type { SectionProps } from "../_lib/sectionTypes";
import { SECTION_CONTAINER } from "@/app/_shared/primitives/SectionFrame";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";

/**
 * "You Might Also Like" — the server copy of `V3SimilarPods` under its gold
 * divider, outside the section registry as in `V3PodcastPage`. Visitors only
 * see it when the admin has picked pods (the empty state and the editor are
 * admin tools, now the Admin Hub's). The cards render at once with the pick's
 * own name and description; each show's artwork, host and counts stream in from
 * its `podcasts` row (the page's sections statement). A card with no artwork, or whose
 * artwork fails, shows the show's initials on its tile; a count not known yet
 * (streaming, or its read failed) keeps its space and shows nothing.
 */

function formatCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : n.toString();
}

export function SimilarPods({ model }: SectionProps) {
  const pods = model.podcast.page_config?.similar_pods ?? [];
  if (pods.length === 0) return null;
  const name = model.podcast.name;

  return (
    <div {...skeletonTarget("similar")}>
      <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2 to-transparent opacity-80 dark:opacity-50" />
      <SectionShell
        title="You Might Also Like"
        subtitle={name ? `If you like ${name}, you may also enjoy these pods` : "If you like this podcast, you may also enjoy these pods"}
        stuckTitle="default"
        collapsible
        className="py-6 sm:py-10 border-t-0"
        innerClassName={SECTION_CONTAINER}
      >
        <Suspense fallback={<Grid pods={pods} facts={{}} />}>
          <StreamedGrid pods={pods} model={model} />
        </Suspense>
      </SectionShell>
    </div>
  );
}

async function StreamedGrid({ pods, model }: { pods: SimilarPod[]; model: PodcastPageModel }) {
  const facts = await model.data.similar();
  return <Grid pods={pods} facts={facts} />;
}

function Grid({ pods, facts }: { pods: SimilarPod[]; facts: Record<string, SimilarPodFacts> }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {pods.map((pod) => (
        <Card key={pod.slug} pod={pod} facts={facts[pod.slug]} />
      ))}
    </div>
  );
}

function Card({ pod, facts }: { pod: SimilarPod; facts?: SimilarPodFacts }) {
  const host = wellFormed(facts?.host ?? pod.host ?? "");
  return (
    <SiteLink
      href={`/podcasts/${pod.slug}`}
      className="group flex flex-row h-[170px] rounded-xl border border-gray-200 dark:border-white/[0.06] bg-white dark:bg-dld-white/[0.02] hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300 overflow-hidden"
    >
      <div className="relative shrink-0 self-stretch w-2/5 max-w-[168px]">
        <ShowArtwork
          name={pod.name}
          src={facts?.imageUrl ?? pod.image_url}
          alt=""
          width={156}
          sizes="156px"
          frameClassName="absolute inset-x-1.5 top-1/2 -translate-y-1/2"
        />
      </div>
      <div className="p-3 flex flex-col flex-1 min-w-0">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white leading-tight line-clamp-2 group-hover:text-dld-violet transition-colors">
          {wellFormed(pod.name)}
        </h3>
        {host && <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5 uppercase tracking-wide line-clamp-1">Host: {host}</p>}
        {pod.description && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed line-clamp-2">{pod.description}</p>}
        <div className="flex items-center gap-3 mt-2">
          <Count icon={Users} n={facts?.nominations} unit="nominees" />
          <Count icon={ThumbsUp} n={facts?.votes} unit="votes" />
        </div>
        <div className="flex items-center gap-1 mt-1 text-xs text-dld-violet/70 group-hover:text-dld-violet transition-colors">
          <span>View podcast</span>
          <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
        </div>
      </div>
    </SiteLink>
  );
}

/** One count line. An unknown count (still streaming, or its read failed) keeps its space but shows nothing, never 0. */
function Count({ icon: Icon, n, unit }: { icon: typeof Users; n: number | null | undefined; unit: string }) {
  const known = typeof n === "number";
  return (
    <span className={`flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 ${known ? "" : "invisible"}`} aria-hidden={known ? undefined : true}>
      <Icon className="w-3 h-3 shrink-0" />
      <span>
        {known ? formatCount(n) : "—"} {unit}
      </span>
    </span>
  );
}
