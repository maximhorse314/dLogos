import type { FooterNomination } from "@/components/footer/footerLogic";
import type { Nominee } from "./data";
import { artThumb, img } from "./hooks";

/**
 * The landing already holds its featured nominations server-side, so it hands
 * them to the site footer rather than letting the footer fetch them again.
 */
export function landingFooterNominations(nominees: Nominee[]): FooterNomination[] {
  return nominees
    .filter((n) => Boolean(n.href))
    .map((n) => ({
      key: `${n.showSlug}:${n.slug || n.handle}`,
      name: n.name,
      showName: n.showName,
      href: n.href,
      faceUrl: n.imageUrl ? img(n.imageUrl) : null,
      artUrl: n.showImageUrl ? artThumb(n.showImageUrl, 160) : null,
      votes: n.votes,
    }));
}
