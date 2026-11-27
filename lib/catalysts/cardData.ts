import { firstNameOf } from "@/lib/catalysts/copy";
import type { CatalystCardFacts } from "@/services/catalysts";
import type { CatalystCardData, CatalystCardStat } from "@/lib/share-templates/shared/types";

/**
 * What the catalyst card IMAGE states (the registry's `nomination.catalyst-card`, the og:image of
 * `/c/<handle>`), shaped from the same catalyst row the page reads (`loadCatalystCard`), so the
 * card and the page cannot disagree. Pure: the server's draw (`services/shareCards/draw/facts.ts`)
 * reads the row, resolves the photos and draws.
 *
 * The image has no viewer, so where the page's words follow who is looking, the card sticks to
 * facts true for anyone: the votes they brought appear once they champion it.
 */

/** A quote longer than this is cut at a word and ends in an ellipsis; the page links the post. */
export const CARD_QUOTE_MAX = 150;

const nf = (n: number) => n.toLocaleString("en-US");

export function cutQuote(text: string, max = CARD_QUOTE_MAX): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.!?-]+$/, "")}…`;
}

function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The card's own data (the pair and its photos come from the page's facts), with its printed page. */
export function catalystCardData(
  { person, nomination: lead }: CatalystCardFacts,
  pageLabel: string,
  imageUrl: string | null,
): Omit<CatalystCardData, "guest" | "podcast" | "cta"> {
  const first = firstNameOf(person.name, person.handle);
  const stats: CatalystCardStat[] = [{ value: nf(lead.voteCount), label: lead.voteCount === 1 ? "vote" : "votes" }];
  if (lead.claimedAt && lead.refCode && lead.broughtCount > 0) {
    stats.push({ value: nf(lead.broughtCount), label: `via ${first}`, tone: "teal" });
  } else {
    stats.push({ value: nf(lead.fanTopicCount), label: lead.fanTopicCount === 1 ? "question" : "questions" });
  }
  const asked = lead.post ? shortDate(lead.post.postedAt) : null;
  if (asked) stats.push({ value: asked, label: "asked" });

  return {
    catalyst: { name: person.name, handle: person.handle, imageUrl, slug: person.slug },
    number: `No. ${String(lead.catalystNumber).padStart(3, "0")}`,
    quote: lead.post ? cutQuote(lead.post.text) : null,
    stats,
    pageLabel,
  };
}
