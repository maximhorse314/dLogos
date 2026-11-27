import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { buildGuestJsonLd, buildGuestSeo, guestArticleTags, guestOgImageAlt, guestTwitterCreator } from "@/lib/nomination/seo";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { loadOgImage } from "@/app/_shared/share/ogImage";
import { getHighResTwitterAvatar } from "@/utils/utils";
import { generateDisplayName } from "@/utils/utils";
import { SITE_OPEN_GRAPH } from "@/app/_shared/lib/metadata";
import type { ResolvedPage } from "@/services/shareCards";
import type { NominationCore, NominationSections } from "./types";

/**
 * The page's `<head>` and JSON-LD, at parity with the Pages route (`GuestPageSEOHead` +
 * `components/GuestSEOHead.tsx`). Every field comes from `lib/nomination/seo.ts` over the
 * page's own `core` + `sections` reads (the same `cache()`d promises the page renders from),
 * so the head costs no extra read. The og:image chain needs only `core` and the page facts read in
 * the same statement, so it runs beside the `sections` read, never after it.
 */

export interface NominationHeadInput {
  core: NominationCore;
  /** `null` when the read failed: keywords, `article:tag`s, freshness and the JSON-LD
   *  topic list drop the topics; everything else is `core`'s. A promise is awaited beside the og chain. */
  sections: HeadSections | null | Promise<HeadSections | null>;
  /** The request's `?t=` (a registry image's token or a custom slot); a repeated `?t=` counts as absent. */
  t: unknown;
  /** The og:image chain's page facts, read in the entity statement with `core` (`data.ogPage()`). */
  ogPage?: Promise<ResolvedPage | null | undefined>;
}

type HeadSections = Pick<NominationSections, "topics" | "questions" | "totalSignatures">;

type ShareTemplateRow = { slot?: number | null; hero_order?: number | null; image_url?: string | null };

async function head({ core, sections, t, ogPage }: NominationHeadInput) {
  const { podcast, nominee, resolvedNominee } = core;
  const [read, og] = await Promise.all([sections, ogImageFor(core, t, ogPage)]);
  const s = read ?? { topics: [], questions: [], totalSignatures: 0 };
  const seo = buildGuestSeo({
    siteUrl: SITE_URL,
    podcast,
    nominee,
    nomineeSlug: resolvedNominee.slug,
    nomineeXHandle: resolvedNominee.x_handle,
    customTitle: core.metadataRow?.custom_title,
    signatureCount: core.signatureCount,
    pledgeEnabled: core.pledgeEnabled,
    pledgeStats: core.pledgeStats,
    firstVoteAt: core.nomination?.first_vote_at,
    topics: s.topics,
    questions: s.questions,
  });
  const image = og?.url ?? `${SITE_URL}/logo_meta.jpg`;
  return { seo, image, alt: og?.alt ?? null, s };
}

/** The og:image chain from `core` and the page facts read with it (the same `cache()`d read for the head and the JSON-LD when no `?t=`). */
function ogImageFor(core: NominationCore, t: unknown, ogPage: NominationHeadInput["ogPage"]) {
  const { podcast, nominee, resolvedNominee } = core;
  if (!resolvedNominee.slug) return null;
  const rows = (core.shareTemplates ?? []) as ShareTemplateRow[];
  return loadOgImage(
    { page: "nomination", ids: { podcast: podcast.slug, person: resolvedNominee.slug } },
    {
      t: typeof t === "string" ? t : null,
      seoDefault: overridesFromPageConfig(core.pageConfig)?.seoDefaultVariant ?? null,
      heroSlot: rows.find((r) => r.hero_order === 1)?.slot ?? null,
      customUrls: Object.fromEntries(rows.filter((r) => r.slot && r.image_url).map((r) => [r.slot, r.image_url])),
      fallbacks: [nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : null, `${SITE_URL}/logo_meta.jpg`],
    },
    ogPage,
  );
}

/** A hidden page renders only for admins, and must never be indexed. */
function robotsFor(hidden: boolean): Metadata["robots"] {
  return hidden ? { index: false, follow: false } : { index: true, follow: true, "max-image-preview": "large" };
}

export async function nominationMetadata(input: NominationHeadInput): Promise<Metadata> {
  const { core } = input;
  const { seo, image, alt, s } = await head(input);
  const { title, description, canonicalUrl: url } = seo;

  return {
    title,
    description,
    keywords: seo.keywords,
    alternates: { canonical: url },
    robots: robotsFor(core.pageConfig?.hidden === true),
    openGraph: {
      ...SITE_OPEN_GRAPH,
      type: "article",
      url,
      title,
      description,
      images: [
        {
          url: image,
          secureUrl: image,
          width: 1200,
          height: 630,
          alt: alt ?? guestOgImageAlt(seo.displayName, core.podcast.name),
          type: "image/jpeg",
        },
      ],
      section: "Podcast Guest Voting",
      ...(seo.modifiedTime ? { modifiedTime: seo.modifiedTime } : {}),
      tags: guestArticleTags(s.topics, s.questions),
    },
    twitter: {
      card: "summary_large_image",
      site: "@dLogosxyz",
      creator: guestTwitterCreator(core.nominee.x_handle),
      title,
      description,
      images: [image],
    },
    // `al:android:url` alone, like the Pages route: Next emits `al:android:package` only when
    // it is non-empty, and there is no app package to name.
    appLinks: { ios: { url }, android: { package: "", url }, web: { url } },
  };
}

/** The `@graph` the page body renders (`GuestSEOHead`'s structured data). */
export async function nominationJsonLd(input: NominationHeadInput): Promise<object> {
  const { core } = input;
  const { seo, image, s } = await head(input);
  return buildGuestJsonLd({
    siteUrl: SITE_URL,
    podcast: core.podcast,
    nominee: core.nominee,
    canonicalUrl: seo.canonicalUrl,
    imageUrl: image,
    voteCount: s.totalSignatures || core.signatureCount,
    topTopics: s.topics,
    topQuestions: s.questions,
    modifiedTime: seo.modifiedTime,
  });
}

