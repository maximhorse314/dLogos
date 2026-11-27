/**
 * A NOMINATION'S LIVE ACTIVITY — the shape, the key, the verb, the age.
 *
 * Client-safe on purpose: the ticker component, the landing snapshot, the
 * /explore payload, the fan dashboard's TanStack read and the server batch
 * loader all import from here, so nothing server-only may enter this file or a
 * Supabase client leaks into the browser bundle through a type import.
 *
 * The verb table and the age formatter live here rather than beside any one
 * surface because six surfaces now render the same line. Their previous homes
 * (prototypes/delphi-landing/components/logic.ts and signalLogic.ts) re-export
 * from here so existing callers and their tests keep working.
 */

/** One pairing a page asks the ticker read about (`services/discovery` `listNominationActivity`). */
export interface NominationActivityRequest {
  podcastId: string;
  /** Canonical identity. Present → the pairing is keyed on it. */
  nomineeProfileId?: string | null;
  /** Legacy fallback, bare or `@`-prefixed; empty for an X-less nominee. */
  xHandle?: string | null;
}

/** One line of a nomination's own activity. */
export interface NominationActivity {
  /** The source row's id — stable, so React keys survive a re-order. */
  id: string;
  /** lib/podcast/assembleActivity.ts's ActivityType. `activityVerb` renders it. */
  kind: string;
  actorName: string;
  createdAt: string;
}

/**
 * THE ONE KEY FORM, used by the batch loader, the API route and every client
 * that reads the result: `<podcastId>:<nomineeProfileId ?? xHandle>`.
 *
 * Profile id FIRST because it is the canonical identity: an X-less nominee has
 * no handle at all, and two X-less nominees on the same show would collide on
 * an empty handle (the same collision `toNomination`'s `id` already defends
 * against by keying on the slug). The handle is the legacy fallback, bare and
 * lowercased so `@Ada`, `Ada` and `ada` cannot key three different buckets.
 *
 * Returns null when the pairing carries NEITHER identifier: there is nothing to
 * ask about, and a `podcastId:` key would silently collect every quiet
 * nomination on that show into one bucket.
 */
export function nominationActivityKey(input: {
  podcastId: string;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
}): string | null {
  const podcastId = String(input.podcastId ?? "").trim();
  if (!podcastId) return null;
  const profileId = String(input.nomineeProfileId ?? "").trim();
  if (profileId) return `${podcastId}:${profileId}`;
  const handle = String(input.xHandle ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  if (handle) return `${podcastId}:${handle}`;
  return null;
}

/**
 * The verb a row renders. Deliberately a LOOKUP that can answer "no": a kind
 * with no entry is dropped by the loader rather than rendered with a guessed
 * verb, because a ticker's whole job is to state something the underlying row
 * actually supports.
 *
 * Keys are assemblePodcastActivity's ActivityType.
 */
const ACTIVITY_VERBS: Record<string, string> = {
  vote: "voted",
  comment: "left a comment",
  share: "shared this",
  topic: "suggested a topic",
  question: "asked a question",
  video_testimonial: "recorded a message",
};

export function activityVerb(kind: string): string | null {
  return ACTIVITY_VERBS[kind] ?? null;
}

/**
 * Relative age against a SNAPSHOT, never the wall clock.
 *
 * Every surface that renders this is either statically generated and
 * CDN-cached or server-rendered, so a `Date.now()` read during render
 * disagrees between server and client and hydration bails (g116). The caller
 * passes the `asOf` its own payload was built with.
 *
 * Deliberately coarse, and it never rounds DOWN into a friendlier unit — 45
 * days reads "1mo", not "6w".
 */
export function relativeAge(createdAt: string, snapshotAt: string): string {
  const delta = Date.parse(snapshotAt) - Date.parse(createdAt);
  if (!Number.isFinite(delta)) return "";
  if (delta < 0) return "just now";
  const mins = Math.floor(delta / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}
