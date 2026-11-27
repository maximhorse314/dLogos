// A frozen copy (2026-10-16) of the HTTP-to-production research module the offline pool builder runs; the app's Spin research is services/spin/research (no HTTP, service map X8).
import { PROD_BASE, normalizeName, prodAvatarUrl, type FetchJson, type ProdPerson } from "./prod";

/**
 * Minting a dLogos speaker page for someone the research found who is not on
 * dLogos yet, through the product API's one call:
 * `POST /api/v2/product/speakers/from-web` (Bearer PRODUCT_API_KEY). It runs the
 * same web search and the same identity rules as the browser flow, and answers
 * created / existing / needs_review.
 *
 * WRITES TO PRODUCTION, so it is off unless `SPIN_CREATE_SPEAKERS=1` and a key
 * is set: the build and the admin hub both drop an unknown person instead,
 * exactly as before, when it is off.
 *
 * Two rules this file keeps, because the call is a write about a real person:
 *   - `needs_review` is never resolved here. dLogos already carries profiles
 *     with that exact name, so which one the research meant is unknown; a guess
 *     would put a real vote behind the wrong person (g29).
 *   - the page that comes back must carry the researched NAME. The search picks
 *     its own top result, and a different someone is a miss, not a match.
 */
export const CREATE_ENABLED_ENV = "SPIN_CREATE_SPEAKERS";
const KEY_ENV = "PRODUCT_API_KEY";

export type CreateOutcome =
  | { status: "created" | "existing"; person: ProdPerson }
  | { status: "needs_review"; matches: string[] }
  | { status: "refused"; reason: string };

/** Off by default. Both an explicit opt-in and a key are required. */
export function creationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[CREATE_ENABLED_ENV] === "1" && Boolean(env[KEY_ENV]);
}

interface SpeakerRef {
  id?: string;
  slug?: string;
  name?: string;
  x_handle?: string | null;
}

interface FromWebData {
  status?: string;
  profile?: SpeakerRef | null;
  matches?: SpeakerRef[];
  search?: { selected?: { name?: string } };
}

interface FromWebEnvelope {
  success?: boolean;
  data?: FromWebData | null;
  error?: string | null;
}

/** What the product API answered, as an outcome this pipeline can act on. Pure. */
export function readOutcome(name: string, body: FromWebEnvelope | null, profile: ProdPerson | null): CreateOutcome {
  if (!body?.success || !body.data) return { status: "refused", reason: body?.error ?? "no answer" };
  const data = body.data;
  if (data.status === "needs_review") return { status: "needs_review", matches: (data.matches ?? []).map((m) => m.slug ?? "?") };
  if (data.status !== "created" && data.status !== "existing") return { status: "refused", reason: data.status ?? "unknown status" };
  const got = data.profile?.name ?? data.search?.selected?.name ?? "";
  if (normalizeName(got) !== normalizeName(name)) return { status: "refused", reason: `the search found ${got || "somebody else"}` };
  if (!profile) return { status: "refused", reason: "the new page could not be read back" };
  return { status: data.status, person: profile };
}

/** The profile as the pool needs it (the create call answers with no photo). */
export async function readProfile(fetchJson: FetchJson, slug: string): Promise<ProdPerson | null> {
  const body = (await fetchJson(`${PROD_BASE}/api/v2/profiles/${encodeURIComponent(slug)}`)) as { data?: Record<string, unknown> } | null;
  const row = body?.data as { id?: string; slug?: string; first_name?: string | null; last_name?: string | null; x_handle?: string | null; image_url?: string | null; x_follower_count?: number | null } | undefined;
  const fullName = [row?.first_name, row?.last_name].filter(Boolean).join(" ").trim();
  const imageUrl = prodAvatarUrl(row?.image_url);
  if (!row?.id || !row.slug || !fullName || !imageUrl) return null;
  return { id: row.id, slug: row.slug, name: fullName, imageUrl, xHandle: row.x_handle ?? null, followers: row.x_follower_count ?? 0 };
}

/**
 * Find or mint this person's dLogos page. Answers `refused` (and writes
 * nothing) when creation is switched off, so every caller can ask the same way.
 */
export async function ensureSpeaker(
  deps: { fetchJson: FetchJson; fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv },
  name: string
): Promise<CreateOutcome> {
  const env = deps.env ?? process.env;
  if (!creationEnabled(env)) return { status: "refused", reason: "creation is off" };
  const doFetch = deps.fetchImpl ?? fetch;
  let body: FromWebEnvelope | null = null;
  try {
    const res = await doFetch(`${PROD_BASE}/api/v2/product/speakers/from-web`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env[KEY_ENV]}`, "user-agent": "Mozilla/5.0 (dLogos Spin research)" },
      body: JSON.stringify({ name }),
      signal: AbortSignal.timeout(90000),
    });
    body = (await res.json().catch(() => null)) as FromWebEnvelope | null;
  } catch {
    return { status: "refused", reason: "the create request did not come back" };
  }
  const slug = body?.data?.profile?.slug;
  const profile = slug ? await readProfile(deps.fetchJson, slug) : null;
  return readOutcome(name, body, profile);
}
