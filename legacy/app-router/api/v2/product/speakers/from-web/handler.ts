import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withProductApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { createProfileFromWebPerson } from "@/services/nomineeProfileService";
import type { NomineeProfile } from "@/services/nomineeProfileService";
import {
  searchWebPeople,
  WebSearchCapError,
  WebSearchNotConfiguredError,
} from "@/services/webPeopleSearch";
import type { CachedWebPerson, CreateFromWebData } from "@/services/webPeopleSearch/types";
import { profileUrlAbsolute } from "@/lib/seo/profileUrl";

/**
 * POST /api/v2/product/speakers/from-web
 *
 * One call: find a person on the web, mint their dLogos speaker page, return
 * its URL.
 *
 * The two browser-facing routes (GET /api/v2/search/web-people then POST
 * /api/v2/profiles/from-web-search) already do this work, but not in a shape an
 * operator can use. They are two round trips with a `{search_id, person_key}`
 * handoff designed for a browser session that holds state between them; neither
 * returns a URL; and they are UNAUTHENTICATED, which is exactly what this
 * endpoint is asked not to be. They also draw the anonymous per-caller
 * allowance (20/day for non-app traffic), which is a bad fit for a named
 * operator. (They are NOT bot-blocked, despite the reputation: withPublicReadApi
 * sets blockBots: false, and a bare curl reaches both on production.)
 *
 * Auth: shared bearer token via `withProductApi` (Bearer <PRODUCT_API_KEY>) —
 * the same gate as the other /api/v2/product/* routes. Unlike those, this one
 * WRITES (it creates a `profiles` row) and spends LLM budget, so the token is
 * for trusted operators only.
 *
 * The search and create work is entirely delegated: this route picks a person
 * out of the search result and maps the create outcome onto a URL. It owns no
 * dedupe, no profile fields, and no identity rules of its own.
 */

// LLM web search runs 7-10s+, and creation adds a Wikipedia image fetch,
// a storage upload and an ES index on top. The default timeout kills both.
export const config = { maxDuration: 60 };

export const BodySchema = z.object({
  // Same bounds as the `q` param on GET /api/v2/search/web-people.
  name: z.string().trim().min(2).max(80),
  // Pick a specific person from a previous call's `alternatives` when the
  // top-ranked result was the wrong someone-of-that-name.
  person_key: z.string().min(8).max(64).optional(),
  // Create even though profiles already carry this exact name. Same override
  // the browser flow's "Already on dLogos" panel sends.
  force: z.boolean().optional(),
  // Escape hatch, same values the public search route accepts: the default
  // (gemini) is one vendor account away from a 429, and an operator with a
  // page to create should not have to wait for a quota to reset.
  provider: z.enum(["openai", "anthropic", "gemini"]).optional(),
});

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
  /** created = a new page exists. existing = they were already on dLogos.
   *  needs_review = profiles already carry this exact name, so which person
   *  the caller meant is genuinely unknown; nothing was created. */
  status: "created" | "existing" | "needs_review";
  /** The speaker page. NULL only on needs_review — a URL is never returned
   *  for a profile this call did not actually resolve. */
  url: string | null;
  profile: SpeakerRef | null;
  /** Populated on needs_review only: the same-name profiles, each with its own
   *  live URL so the operator can look before deciding. */
  matches: SpeakerRef[];
  search: {
    search_id: string;
    query: string;
    provider: string;
    cached: boolean;
    /** Who the search was resolved to. Absent `person_key`, this is the
     *  top-ranked result — stated so a wrong pick is visible, not silent. */
    selected: WebCandidate;
    /** The other people the search found. Re-send one of these `person_key`s
     *  to correct a wrong pick in a single follow-up call. */
    alternatives: WebCandidate[];
  };
}

/** profiles has no `name` column (g131) — compose it. */
function displayName(p: NomineeProfile): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.slug;
}

function toSpeakerRef(p: NomineeProfile): SpeakerRef {
  return {
    id: p.id,
    slug: p.slug,
    name: displayName(p),
    x_handle: p.x_handle,
    url: profileUrlAbsolute(p.slug),
  };
}

function toCandidate(p: CachedWebPerson): WebCandidate {
  return { name: p.name, headline: p.headline, person_key: p.person_key };
}

/**
 * Choose which of the search results to create. Explicit `person_key` wins;
 * otherwise the top-ranked result, with every other result returned so the
 * caller can see what was NOT chosen.
 */
export function selectPerson(
  people: CachedWebPerson[],
  personKey?: string,
): { person: CachedWebPerson; alternatives: CachedWebPerson[] } | null {
  if (people.length === 0) return null;
  const person = personKey ? people.find((p) => p.person_key === personKey) : people[0];
  if (!person) return null;
  return { person, alternatives: people.filter((p) => p.person_key !== person.person_key) };
}

/** Map a create outcome onto the response body. Pure; no I/O. */
export function toResponseData(
  create: CreateFromWebData,
  search: { search_id: string; query: string; provider: string; cached: boolean },
  selected: CachedWebPerson,
  alternatives: CachedWebPerson[],
): ProductSpeakerFromWebData {
  const base = {
    search: {
      ...search,
      selected: toCandidate(selected),
      alternatives: alternatives.map(toCandidate),
    },
  };

  if (create.profile) {
    const ref = toSpeakerRef(create.profile);
    return {
      status: create.created ? "created" : "existing",
      url: ref.url,
      profile: ref,
      matches: [],
      ...base,
    };
  }

  return {
    status: "needs_review",
    url: null,
    profile: null,
    matches: (create.existing_candidates ?? []).map(toSpeakerRef),
    ...base,
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await withProductApi(req, res, { allowedMethods: ["POST"] });
  if (!gate.success) return;

  // Server-authoritative, and the same flag the two browser routes read: this
  // endpoint must never be a way around a feature that is switched off.
  if (process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED !== "true") {
    return res.status(503).json(
      errorResponse("web_people_search_disabled", "Web search is currently unavailable."),
    );
  }

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(
      errorResponse(
        "invalid_body",
        "Send a JSON body with a name of 2 to 80 characters.",
      ),
    );
  }
  const { name, person_key, force, provider } = parsed.data;

  const supabase = createBackendServiceRoleClient();

  let search;
  try {
    search = await searchWebPeople(
      { supabase },
      {
        query: name,
        provider,
        surface: "product_api",
        // Deliberately NULL: the per-caller daily limit buckets ANONYMOUS
        // callers by a hash of their IP to stop one client eating everyone
        // else's allowance. This caller is authenticated by a shared secret,
        // so that control does not apply to it — and the 20/day external tier
        // would make the endpoint useless for what it exists to do. The global
        // WEB_PEOPLE_SEARCH_DAILY_CAP still bounds spend, and every call is
        // still recorded in web_search_calls under surface='product_api'.
        // (WebSearchCallerCapError therefore cannot be thrown here.)
        callerHash: null,
        // Honest label: this is not our web app. The column's CHECK constraint
        // allows only 'app' | 'external'.
        callerTier: "external",
      },
    );
  } catch (e) {
    if (e instanceof WebSearchCapError) {
      return res.status(429).json(
        errorResponse(
          "web_people_search_cap",
          "Today's platform-wide web search limit is used up. This resets at 00:00 UTC.",
        ),
      );
    }
    if (e instanceof WebSearchNotConfiguredError) {
      return res.status(503).json(
        errorResponse("web_people_search_not_configured", "Web search is currently unavailable."),
      );
    }
    console.error("[product speakers/from-web] search failed:", e);
    return res.status(500).json(
      errorResponse("web_people_search_failed", "Couldn't search the web right now. Please try again."),
    );
  }

  const picked = selectPerson(search.people, person_key);
  if (!picked) {
    // Two different causes, two different codes: nothing was found at all vs.
    // the caller referenced a person this search does not contain.
    return person_key
      ? res.status(404).json(
          errorResponse(
            "unknown_person_key",
            "That person_key is not in this search. Send the name on its own to see the current results.",
          ),
        )
      : res.status(404).json(
          errorResponse(
            "no_web_results",
            `The web search found nobody for "${name}". Try their full name.`,
          ),
        );
  }

  let create: CreateFromWebData;
  try {
    create = await createProfileFromWebPerson({
      person: picked.person,
      provenance: { query: search.query, provider: search.provider },
      force,
    });
  } catch (e) {
    console.error("[product speakers/from-web] create failed:", e);
    return res.status(500).json(
      errorResponse("speaker_create_failed", "Couldn't create that speaker page. Please try again."),
    );
  }

  const data = toResponseData(
    create,
    {
      search_id: search.search_id,
      query: search.query,
      provider: search.provider,
      cached: search.cached,
    },
    picked.person,
    picked.alternatives,
  );

  const message =
    data.status === "created"
      ? "Speaker page created."
      : data.status === "existing"
        ? "That speaker is already on dLogos."
        : `${data.matches.length} profile(s) already carry that name. Open one, or send force: true to create a new speaker page.`;

  return res.status(200).json(successResponse(data, message));
}
