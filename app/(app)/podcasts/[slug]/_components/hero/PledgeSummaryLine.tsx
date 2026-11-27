import { Suspense } from "react";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import type { PledgeSummary } from "../../_lib/loaders/bundles";
import { liveData } from "../../_lib/liveModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";

/**
 * The show-level pledge position directly under the hero (`V3PodcastPage`, P6a U3). Whether it
 * shows at all comes from the cached summary (content tier), so a show without pledges draws
 * nothing and no skeleton (its designed empty state); the figure is a live hole whose fallback is
 * the cached figure (same line, same size). The figure is the whole show's (every nomination).
 */
export async function PledgeSummaryLine({ model }: SectionProps) {
  const summary = await model.data.pledgeSummary();
  if (!summary || summary.totalAmountCents <= 0) return null;
  return (
    <Suspense fallback={<Line summary={summary} />}>
      <LiveLine model={model} cached={summary} />
    </Suspense>
  );
}

/**
 * The current figure. A failed read keeps the cached figure, so the line keeps its box; only a read
 * that answers "no pledges" (every pledge withdrawn or hidden since the cache) draws no line.
 */
async function LiveLine({ model, cached }: SectionProps & { cached: PledgeSummary }) {
  const live = await liveData(model).pledgeSummary();
  const summary = live ? live.summary : cached;
  return summary && summary.totalAmountCents > 0 ? <Line summary={summary} /> : null;
}

function Line({ summary }: { summary: PledgeSummary }) {
  return (
    <div {...skeletonTarget("pledge-line")} className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
      <p className="text-[13px] font-medium text-dld-goldInk dark:text-dld-gold2">
        {PLEDGE_DISCOVERY_COPY.showAggregate(formatCents(summary.totalAmountCents), summary.nominationCount)}
      </p>
    </div>
  );
}
