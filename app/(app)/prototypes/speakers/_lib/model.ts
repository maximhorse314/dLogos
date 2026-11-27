import { SITE_URL } from "@/lib/seo";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { deriveTriad, type Triad } from "./derive";
import { speakerEntry, voteSlug } from "./registry";
import type { MockLayer, ResearchDossier, SpeakerKey } from "./schema";
import { parseStreamProfile, type StreamProfile } from "./stream";

export type PageModel = {
  key: SpeakerKey;
  research: ResearchDossier;
  mock: MockLayer;
  profile: StreamProfile;
  triad: Triad;
  pagePath: string;
  /** The real nominate flow, the speaker pre-filled for this deployment's database. */
  voteHref: string;
  /** Per requested show (keyed by its id): the flow with the speaker and that show both locked. */
  showVoteHref: Record<string, string>;
  /** The speaker's live profile on dlogos.xyz: this prototype route 404s there. */
  shareUrl: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Every page-level decision, computed once per request (migration doc §1.7). `supabaseUrl` is a
 * parameter only so tests can choose the database.
 */
export function buildPageModel(
  key: SpeakerKey,
  searchParams: SearchParams,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
): PageModel {
  const { research, mock } = speakerEntry(key);
  const pagePath = `/prototypes/speakers/${key}`;
  const guest = voteSlug(research.identity.dlogosSlug, supabaseUrl);
  const flow = (podcast: string | null) => nominateFlowHref({ entry: "nominate", podcast, guest, returnTo: pagePath });
  return {
    key,
    research,
    mock,
    profile: parseStreamProfile(searchParams.stream),
    triad: deriveTriad(research, mock),
    pagePath,
    voteHref: flow(null),
    showVoteHref: Object.fromEntries(
      mock.requested.map((r) => [r.id, flow(r.show.dlogosSlug ? voteSlug(r.show.dlogosSlug, supabaseUrl) : null)]),
    ),
    shareUrl: `${SITE_URL}/profiles/${research.identity.dlogosSlug.prod}`,
  };
}
