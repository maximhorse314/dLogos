/**
 * A page's families as tiles (the podcast and speaker share sections, the hub
 * gallery): the registry's entries for the page, each built by its builder
 * (`lib/share-templates/registry.ts`, `builders.ts`), plus the availability split.
 * Not a list of its own: the registry is the one list.
 */

import { candidateAvailability, type Availability } from "./availability";
import { CANDIDATE_LABEL } from "./types";
import type { CandidateData, CandidateKind, PodcastCardData, SpeakerCardData, SpeakerMomentumData } from "./types";
import { shareImagesOf } from "../registry";
import { buildShareImage, type ShareFactsByPage } from "../builders";

/** One tile: a family id scoped to its entity, the kind it draws, its label, its data. */
export interface CandidateFamily {
  id: string;
  kind: CandidateKind;
  label: string;
  item: CandidateData;
}

/** A page's families from the registry, in registry order, each built by its entry's builder. */
function familiesOf<P extends "podcast" | "speaker">(page: P, facts: ShareFactsByPage[P]): CandidateFamily[] {
  return shareImagesOf(page).map((key) => {
    const item = buildShareImage(key, facts as never);
    return { id: key.slice(page.length + 1), kind: item.kind, label: CANDIDATE_LABEL[item.kind], item };
  });
}

export function podcastFamilies(card: PodcastCardData): CandidateFamily[] {
  return familiesOf("podcast", { card });
}

export function speakerFamilies(card: SpeakerCardData, momentum: SpeakerMomentumData): CandidateFamily[] {
  return familiesOf("speaker", { card, momentum });
}

export interface WithheldFamily<T> {
  family: T;
  /** `availability()`'s own sentence. Admin-facing; the public sections keep it
   *  out of the DOM's reading order and only carry it as an attribute. */
  reason: string;
}

export interface FamilySplit<T> {
  offered: T[];
  withheld: WithheldFamily<T>[];
}

/**
 * The register's rule applied to a list: a family whose fact is missing is
 * WITHHELD with its reason rather than drawn hollow. The hub greys those tiles;
 * a public section simply does not offer them.
 *
 * Generic over anything carrying an `item`, so a caller that has already
 * decorated its families (with resolved overrides, say) gets its own shape
 * back rather than having to re-join on id.
 */
export function splitByAvailability<T extends { item: CandidateData }>(families: T[]): FamilySplit<T> {
  const offered: T[] = [];
  const withheld: WithheldFamily<T>[] = [];
  for (const family of families) {
    const a: Availability = candidateAvailability(family.item);
    if (a.available) offered.push(family);
    else withheld.push({ family, reason: a.reason ?? "Not offered for this data" });
  }
  return { offered, withheld };
}
