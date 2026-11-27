import type { RankedNomination } from "@/services/discovery";
import { toDeckNomination, type HottestNomination } from "./deckNomination";

/**
 * The "next nominations" deck: a fan's personalized recommendations topped up with trending ones,
 * both `RankedNomination`s from `services/discovery`, in the deck shape the cards render. Used by
 * the dashboard's "Suggested for you" and the onboarding "aha" deck (`loadAhaDeck`).
 */
export function recommendedDeck(personalized: RankedNomination[], trending: HottestNomination[], limit: number): HottestNomination[] {
  const key = (n: HottestNomination) => `${n.top_podcast_id}:${n.nominee_profile_id}`;
  const merged = personalized.slice(0, limit).map(toDeckNomination);
  const seen = new Set(merged.map(key));
  for (const n of trending) {
    if (merged.length >= limit) break;
    if (seen.has(key(n))) continue;
    seen.add(key(n));
    merged.push(n);
  }
  return merged;
}
