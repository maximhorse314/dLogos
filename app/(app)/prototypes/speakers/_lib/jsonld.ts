import { isoDuration } from "./format";
import type { BriefItem, ResearchDossier } from "./schema";

const BRIEF_TYPE: Record<BriefItem["kind"], string> = {
  news: "NewsArticle",
  paper: "ScholarlyArticle",
  book: "Book",
  podcast: "PodcastEpisode",
  talk: "CreativeWork",
};

function briefItem(b: BriefItem): Record<string, unknown> {
  const base = {
    "@type": BRIEF_TYPE[b.kind],
    url: b.url,
    datePublished: b.date,
    publisher: { "@type": "Organization", name: b.publisher },
  };
  return b.kind === "news" ? { ...base, headline: b.title } : { ...base, name: b.title };
}

/**
 * Structured data for the page (spec §7): a ProfilePage whose main entity is the Person, with
 * the recent appearances and the briefing as lists. Built from the real dossier only: nothing
 * from the mock layer is stated to crawlers.
 */
export function buildSpeakerJsonLd(
  research: ResearchDossier,
  pageUrl: string,
): { "@context": string; "@graph": Record<string, unknown>[] } {
  const { identity } = research;
  const person = `${pageUrl}#person`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${pageUrl}#page`,
        url: pageUrl,
        name: `${identity.name}: conversations, causes and fan demand`,
        dateModified: research.researchedAt,
        mainEntity: { "@id": person },
      },
      {
        "@type": "Person",
        "@id": person,
        name: identity.name,
        description: identity.role,
        image: identity.portraitUrl,
        sameAs: identity.sameAs,
        ...(identity.awards.length > 0 ? { award: identity.awards } : {}),
        subjectOf: [{ "@id": `${pageUrl}#appearances` }, { "@id": `${pageUrl}#briefing` }],
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#appearances`,
        name: `Recent podcast appearances by ${identity.name}`,
        itemListElement: research.appearances.map((a, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "PodcastEpisode",
            name: a.title,
            url: a.url,
            datePublished: a.date,
            timeRequired: isoDuration(a.durationSec),
            partOfSeries: { "@type": "PodcastSeries", name: a.show.name },
          },
        })),
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#briefing`,
        name: `The latest on ${identity.name}`,
        itemListElement: research.briefing.items.map((b, i) => ({ "@type": "ListItem", position: i + 1, item: briefItem(b) })),
      },
    ],
  };
}
