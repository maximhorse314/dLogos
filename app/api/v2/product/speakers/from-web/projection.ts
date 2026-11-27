import type { PersonRow } from "@/services/profiles";
import type { CachedWebPerson, MintByName } from "@/services/webPeopleSearch";
import { profileUrlAbsolute } from "@/lib/seo/profileUrl";

/** POST /api/v2/product/speakers/from-web's reply, as the operator reads it. */

interface WebCandidate {
  name: string;
  headline: string;
  person_key: string;
}

interface SpeakerRef {
  id: string;
  slug: string;
  name: string;
  x_handle: string | null;
  url: string;
}

export interface ProductSpeakerFromWebData {
  /** created = a new page exists. existing = they were already on dLogos. needs_review = profiles
   *  already carry this exact name, so which person the caller meant is unknown; nothing was created. */
  status: "created" | "existing" | "needs_review";
  /** The speaker page; null only on needs_review. */
  url: string | null;
  profile: SpeakerRef | null;
  /** On needs_review only: the same-name profiles, each with its own URL. */
  matches: SpeakerRef[];
  search: {
    search_id: string;
    query: string;
    provider: string;
    cached: boolean;
    /** Who the search was resolved to (absent `person_key`, the top-ranked result). */
    selected: WebCandidate;
    /** The other people the search found; re-send one's `person_key` to correct a wrong pick. */
    alternatives: WebCandidate[];
  };
}

/** profiles has no `name` column (g131): compose it. */
const displayName = (p: PersonRow) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.slug;

const toSpeakerRef = (p: PersonRow): SpeakerRef => ({ id: p.id, slug: p.slug, name: displayName(p), x_handle: p.x_handle, url: profileUrlAbsolute(p.slug) });

const toCandidate = (p: CachedWebPerson): WebCandidate => ({ name: p.name, headline: p.headline, person_key: p.person_key });

/** The reply for a mint. Pure. */
export function toResponseData({ search, person, alternatives, create }: MintByName): ProductSpeakerFromWebData {
  const base = {
    search: {
      search_id: search.search_id,
      query: search.query,
      provider: search.provider,
      cached: search.cached,
      selected: toCandidate(person),
      alternatives: alternatives.map(toCandidate),
    },
  };
  if (create.profile) {
    const ref = toSpeakerRef(create.profile);
    return { status: create.created ? "created" : "existing", url: ref.url, profile: ref, matches: [], ...base };
  }
  return { status: "needs_review", url: null, profile: null, matches: (create.existing_candidates ?? []).map(toSpeakerRef), ...base };
}

export function replyMessage(data: ProductSpeakerFromWebData): string {
  if (data.status === "created") return "Speaker page created.";
  if (data.status === "existing") return "That speaker is already on dLogos.";
  return `${data.matches.length} profile(s) already carry that name. Open one, or send force: true to create a new speaker page.`;
}
