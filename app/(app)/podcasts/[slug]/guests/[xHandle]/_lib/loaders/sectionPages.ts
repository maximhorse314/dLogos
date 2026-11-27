import { cache } from "react";
import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { callService } from "@/lib/services/callService";
import { getNominationSectionPages, type NominationUpdatesPage } from "@/services/nominations";
import type { CatalystsPage } from "@/services/catalysts";
import type { VoicesPage } from "@/services/media";
import { toPublicBeneficiaryList } from "@/lib/pledging/beneficiary";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { shapePairQuery, toShapePage, type ShapeTotals } from "@/app/_shared/sections/shape/load";
import { SHAPE_INITIAL } from "@/app/_shared/sections/shape/ShapeBody";
import { loadVoicesEmbedsCached, type VoicesPageData } from "@/app/_shared/sections/voices";
import type { Topic } from "@/interfaces/podcast";
import { timedQuery } from "../timing";
import { inWave2 } from "@/app/_shared/lib/waves";

/** Key Catalysts' page size: a phone reads up to 12 at once (one swipe rail, so the page does not grow). */
export const CATALYSTS_PAGE_SIZE = 12;

/** How many updates page `page` shows (2, then 5 more a page). */
export const updatesVisibleFor = (page: number) => 2 + (page - 1) * 5;

/** What the section pages statement holds, each part as its section renders it. */
interface SectionPages {
  /** Who the Pledges go to (`findBeneficiariesBySlug`, public shape); null: none, or no pledging. */
  beneficiary: PublicBeneficiaryListResponse | null;
  /** What People Are Saying's first page, before its embeds (`loadNominationVoices`). */
  voices: VoicesPage;
  /** Shape's default state: All, most upvoted, one row past the first three. */
  shape: { rows: Topic[]; totals: ShapeTotals };
  catalysts: CatalystsPage;
  updates: NominationUpdatesPage;
}

/**
 * THE SECTION PAGES, ONE statement (content tier; `services/nominations` `getNominationSectionPages`):
 * the Pledges section's beneficiaries and the first pages of What People Are Saying, Shape the
 * Conversation, Key Catalysts and Updates, keyed by the route's slugs (the statement resolves the pair),
 * so it never waits for `core`'s ids: it starts once `core` has settled (the second wave). Each part has the builder and mapper its section's swap
 * action reads; a region reading one part awaits the whole statement (they land together: the sections
 * below the fold). A failed read is held seconds and each part degrades as its section did on its own
 * read: no beneficiary, no voices, no catalysts, no updates; Shape throws to its boundary.
 */
export const loadSectionPages = cache((podcastSlug: string, nomineeSlug: string): Promise<SectionPages | null> =>
  inWave2(() => sectionPagesCached(podcastSlug, nomineeSlug)).catch((error) => {
    rethrowNextErrors(error);
    console.error("[nomination] section pages failed", { podcastSlug, nomineeSlug, error });
    return null;
  }),
);

async function sectionPagesCached(podcastSlug: string, nomineeSlug: string): Promise<SectionPages | null> {
  "use cache";
  cacheLife("content");
  const ctx = { slug: podcastSlug, nomineeSlug };
  return nullOnFailure(
    "section pages",
    async () => {
      const query = {
        pair: { podcastSlug, nomineeSlug },
        voices: { shown: NOMINATION_PAGE_LIMITS.embeddedMedia },
        shape: shapePairQuery(`${podcastSlug}/${nomineeSlug}`, null, "most_upvoted", SHAPE_INITIAL + 1),
        catalysts: { limit: CATALYSTS_PAGE_SIZE },
        updates: { limit: updatesVisibleFor(1) },
      };
      const { data } = await timedQuery("section pages", callService(getNominationSectionPages, query), ctx);
      return {
        beneficiary: data.beneficiaries ? toPublicBeneficiaryList(data.beneficiaries) : null,
        voices: data.voices,
        shape: toShapePage(data.shape),
        catalysts: data.catalysts,
        updates: data.updates,
      };
    },
    { page: "nomination", ...ctx },
  );
}

/** Who the Pledges go to; null when the read failed (logged), nobody is assigned, or the nomination takes no pledges. */
export const loadNominationBeneficiary = cache(async (podcastSlug: string, nomineeSlug: string) => (await loadSectionPages(podcastSlug, nomineeSlug))?.beneficiary ?? null);

/** Key Catalysts' and "Championed by"'s first page (`CATALYSTS_PAGE_SIZE`), with the list's total. */
export const loadCatalysts = cache(async (podcastSlug: string, nomineeSlug: string): Promise<CatalystsPage> => (await loadSectionPages(podcastSlug, nomineeSlug))?.catalysts ?? { catalysts: [], total: 0 });

/** The newest updates (page 1) and the list's total, for "Show more". */
export const loadUpdates = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationUpdatesPage> => (await loadSectionPages(podcastSlug, nomineeSlug))?.updates ?? { updates: [], total: 0 });

/** Shape's default state (All, most upvoted); throws when the read failed, to the section's boundary. */
export const loadNominationShape = cache(async (podcastSlug: string, nomineeSlug: string) => {
  const pages = await loadSectionPages(podcastSlug, nomineeSlug);
  if (!pages) throw new Error("[shape] rows failed");
  return pages.shape;
});

const NO_VOICES: VoicesPageData = { media: { rows: [], total: 0, tweets: {}, reddit: {} }, links: { rows: [], total: 0 } };

/** What People Are Saying's first page as it renders (its tweets and Reddit embeds fetched in the content tier). */
export const loadNominationVoices = cache(async (podcastSlug: string, nomineeSlug: string): Promise<VoicesPageData> => {
  const pages = await loadSectionPages(podcastSlug, nomineeSlug);
  return pages ? loadVoicesEmbedsCached(pages.voices) : NO_VOICES;
});
