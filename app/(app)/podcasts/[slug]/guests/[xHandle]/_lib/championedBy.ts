import type { NominationCatalyst } from "@/services/catalysts";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * WHO IS CHAMPIONING THIS NOMINATION, as faces under the hero.
 *
 * Champions only: catalysts who claimed it (Sign in with X) or whom ops marked as
 * backing it, both of which set `supported`. Researched catalysts who never said a word
 * stay in Key Catalysts; "Championed by" is a statement about people, so it names only
 * people who confirmed it (docs/architecture/catalyst-claim.md).
 *
 * Only champions with a name and a photo make the row: it is a row of faces, and an
 * initials disc there reads as a broken image next to real ones. The "+N" counts the
 * other champions. Each face links to that person's catalyst page when they have one.
 */
export interface ChampionFace {
  id: string;
  name: string;
  imageUrl: string;
  descriptor: string | null;
  why: string | null;
  /** `/c/<handle>`, or null when the champion has no page (link to Key Catalysts instead). */
  href: string | null;
}

const MAX_WHY = 140;

/** The first sentence of the "why their voice matters" text, capped for a hover card. */
function firstSentence(text: string | null): string | null {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^.*?[.!?](?=\s|$)/);
  const sentence = (match ? match[0] : trimmed).trim();
  return sentence.length > MAX_WHY ? `${sentence.slice(0, MAX_WHY - 1).trimEnd()}…` : sentence;
}

export function championFaces(catalysts: NominationCatalyst[], max = 5): { faces: ChampionFace[]; more: number } {
  const champions = catalysts.filter((c) => c.supported);
  const faces: ChampionFace[] = [];
  for (const c of champions) {
    if (faces.length >= max) break;
    const name = c.name?.trim();
    const imageUrl = c.image_url ? imageUrlOr(c.image_url, "") : "";
    if (!name || !imageUrl) continue;
    faces.push({
      id: c.id,
      name,
      imageUrl,
      descriptor: c.descriptor?.trim() || null,
      why: firstSentence(c.comment),
      href: c.catalyst_path ?? null,
    });
  }
  return { faces, more: Math.max(0, champions.length - faces.length) };
}
