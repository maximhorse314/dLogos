// ops-runner/src/podcastIndex/speakers/gold.ts
// The hand-labelled gold set for speaker resolution (spec §11 P0/P3). P3's
// precision gate (>= 98%) is measured with evaluateLinks against these files.
import fs from "fs";
import path from "path";
import { z } from "zod";

import { SPEAKER_ROLES, type SpeakerRole } from "@/schemas/podcast-index";

export { SPEAKER_ROLES };
export type { SpeakerRole };

export const GoldSpeakerSchema = z.object({
  name: z.string().min(3),
  role: z.enum(SPEAKER_ROLES),
  /** Production profile slug, or null when the person has no dLogos profile. */
  profileSlug: z.string().min(1).nullable(),
});

export const GoldEpisodeSchema = z.object({
  podcastSlug: z.string().min(1),
  episodeGuid: z.string().min(1),
  title: z.string().min(1),
  audioUrl: z.string().url(),
  publishedAt: z.string().datetime({ offset: true }),
  format: z.enum(["interview", "panel", "cohost", "narrative"]),
  speakers: z.array(GoldSpeakerSchema).min(1),
  labelledBy: z.string().min(1),
  labelledAt: z.string().min(1),
});
export const GoldFileSchema = z.array(GoldEpisodeSchema).min(1);
export type GoldEpisode = z.infer<typeof GoldEpisodeSchema>;

export interface PredictedSpeaker {
  name: string;
  role: SpeakerRole;
  profileSlug: string | null;
}
export interface PredictedEpisode {
  episodeGuid: string;
  speakers: PredictedSpeaker[];
}
export interface FalseLink {
  episodeGuid: string;
  name: string;
  predicted: string;
  expected: string | null;
}
export interface LinkReport {
  predictedLinks: number;
  correctLinks: number;
  goldLinks: number;
  precision: number;
  recall: number;
  falseLinks: FalseLink[];
  missingEpisodes: string[];
}

const fold = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Link-level precision/recall: a link is (episode, profile). Names never count, only profiles. */
export function evaluateLinks(gold: GoldEpisode[], predicted: PredictedEpisode[]): LinkReport {
  const byGuid = new Map(predicted.map((p) => [p.episodeGuid, p]));
  let predictedLinks = 0;
  let correctLinks = 0;
  let goldLinks = 0;
  const falseLinks: FalseLink[] = [];
  const missingEpisodes: string[] = [];

  for (const g of gold) {
    const goldSlugs = new Set(g.speakers.map((s) => s.profileSlug).filter((s): s is string => !!s));
    goldLinks += goldSlugs.size;
    const p = byGuid.get(g.episodeGuid);
    if (!p) {
      missingEpisodes.push(g.episodeGuid);
      continue;
    }
    const seen = new Set<string>();
    for (const s of p.speakers) {
      if (!s.profileSlug || seen.has(s.profileSlug)) continue;
      seen.add(s.profileSlug);
      predictedLinks++;
      if (goldSlugs.has(s.profileSlug)) {
        correctLinks++;
      } else {
        const expected = g.speakers.find((gs) => fold(gs.name) === fold(s.name))?.profileSlug ?? null;
        falseLinks.push({ episodeGuid: g.episodeGuid, name: s.name, predicted: s.profileSlug, expected });
      }
    }
  }

  return {
    predictedLinks,
    correctLinks,
    goldLinks,
    precision: predictedLinks === 0 ? 1 : correctLinks / predictedLinks,
    recall: goldLinks === 0 ? 1 : correctLinks / goldLinks,
    falseLinks,
    missingEpisodes,
  };
}

/** Every *.json file in `dir`, each a GoldFileSchema array, flattened. Throws on an invalid file. */
export function loadGoldSet(dir: string): GoldEpisode[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => GoldFileSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}
