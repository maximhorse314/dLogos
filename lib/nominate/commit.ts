import type { Podcast } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";
import {
  postNominationSignature,
  type SignaturePostResult,
} from "@/lib/nomination/postNominationSignature";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { Show, Speaker } from "./data";

/**
 * Turning a pairing built on this stage into a real vote.
 *
 * The write itself goes through the app's one vote chokepoint — never a bare
 * signatures POST — so this flow inherits the analytics event, the Meta Pixel
 * Lead, the favourites broadcast and the share-image refresh for free, and
 * cannot drift from every other vote surface.
 *
 * THE COMMENT RIDES ALONG. The chokepoint takes `{ comment }` and sends it in
 * the same POST as the signature, which is deliberate upstream: the Slack
 * notifier fires on INSERT, so a comment attached in a second request never
 * reaches the notification. That is why the vote is not cast when the pairing
 * completes — it is cast when the comment step commits, with or without a
 * comment.
 */

/**
 * The one thing this stage cannot supply on its own.
 *
 * The signatures endpoint is keyed by podcast UUID, and the pairing data this
 * prototype was built on carries slugs only — it was assembled for a surface
 * that never wrote anything. Resolving slug -> id is a bridge, not a design:
 * once both rails read live search the results already carry real podcasts and
 * this whole function goes away.
 *
 * Cached per session because the same show is picked repeatedly while a fan
 * tries pairings, and this would otherwise re-hit the API on every attempt.
 */
/*
 * resolvePodcast is GONE. It existed because the frozen snapshot carried slugs
 * only, so a vote had to translate slug -> podcast UUID before it could be
 * posted. The rails read live search now and every show arrives with its real
 * id, exactly as that function's own comment predicted.
 */

/**
 * The stage's speaker as the app's identity type.
 *
 * A web-search pick has no canonical row yet, so it cannot be turned into an
 * identity here — `ensureProfile` below mints one first and hands this the
 * resulting speaker.
 */
export function toUserIdentity(speaker: Speaker): UserIdentity | null {
  if (speaker.key.startsWith("web:")) return null;
  const [first, ...rest] = speaker.name.split(/\s+/);
  /*
   * Slug-first, handle as the legacy fallback (d10). An X-less speaker has no
   * handle at all and is still votable — the endpoint routes on the slug — so
   * sending only a handle would have made them unvotable here.
   */
  if (!speaker.slug && !speaker.handle) return null;
  return {
    first_name: first,
    last_name: rest.join(" ") || undefined,
    slug: speaker.slug ?? undefined,
    x_handle: speaker.handle ? `@${speaker.handle.replace(/^@/, "").toLowerCase()}` : undefined,
    image_url: speaker.imageUrl || undefined,
  };
}

export type CommitOutcome =
  /**
   * `speaker` is who the vote was cast for: a web-search pick comes back as the
   * real profile it was minted into. A caller that links onward must name that
   * profile, not the pick (BLD-2544).
   */
  | { ok: true; result: SignaturePostResult; speaker: Speaker }
  | { ok: false; reason: "needs-auth" | "unresolvable" | "failed" }
  | { ok: false; reason: "needs-review"; existing: ExistingProfile[] };

/** A profile already on dLogos that a web pick may be (from-web-search's `existing_candidates`). */
export interface ExistingProfile {
  slug: string;
  name: string;
}

export type EnsureProfileOutcome =
  | { ok: true; speaker: Speaker }
  | { ok: false; reason: "unresolvable" }
  | { ok: false; reason: "needs-review"; existing: ExistingProfile[] };

/**
 * One request per (search, person) for the page's lifetime. The stage mints at
 * the TAP and the commit asks again moments later, often while the first
 * request is still in flight; both must get the same answer, never two creates.
 * A failure is forgotten so the fan can try again.
 */
const minted = new Map<string, Promise<EnsureProfileOutcome>>();

/**
 * Mint the real profile behind a web-search pick, and return the speaker as the
 * database now knows them.
 *
 * WHY THIS RUNS AT PICK TIME (PairStage's `pickWebPerson`): tapping a result is
 * the fan choosing that person, and a vote can only stand on a real row. Minting
 * only at commit left the pairing unvotable whenever that late write failed, and
 * lost the pick entirely across an OAuth redirect (the pending-flow record does
 * not carry the web marker). The commit still calls this, and gets the pick's
 * result from the cache above. Browsing results still writes nothing.
 *
 * The endpoint takes (search_id, person_key) and re-reads the CACHED search
 * server-side, so a client cannot invent a person to create. It also runs the
 * Apify handle verification before persisting, which is what stops an
 * unverified @handle becoming a real profile's canonical identity (g29).
 *
 * `existing_candidates` is not a failure and not a success: the server found
 * profiles that may already be this person, and picking between them is a human
 * decision. It is reported as "needs-review" rather than resolved by guessing,
 * because guessing wrong attributes a vote to the wrong person.
 */
export function ensureProfile(speaker: Speaker): Promise<EnsureProfileOutcome> {
  if (!speaker.web) return Promise.resolve({ ok: true, speaker });
  // No cached search means nothing to create from (an empty result set is
  // deliberately never cached), so say unresolvable rather than post junk.
  if (!speaker.web.searchId) return Promise.resolve({ ok: false, reason: "unresolvable" });

  const key = `${speaker.web.searchId}:${speaker.web.personKey}`;
  const cached = minted.get(key);
  if (cached) return cached;
  const request = mintProfile(speaker, speaker.web).then((outcome) => {
    if (!outcome.ok) minted.delete(key);
    return outcome;
  });
  minted.set(key, request);
  return request;
}

async function mintProfile(
  speaker: Speaker,
  web: { searchId: string; personKey: string },
): Promise<EnsureProfileOutcome> {
  try {
    const res = await fetch("/api/v2/profiles/from-web-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        search_id: web.searchId,
        person_key: web.personKey,
      }),
    });
    const body = await res.json();
    if (!res.ok || !body?.success || !body?.data) return { ok: false, reason: "unresolvable" };

    const data = body.data as {
      created?: boolean;
      profile?: { id?: string | null; slug?: string | null; x_handle?: string | null };
      existing_candidates?: Array<{ slug?: string | null; first_name?: string | null; last_name?: string | null }>;
    };
    if (data.existing_candidates?.length) {
      const existing = data.existing_candidates.flatMap((c) =>
        c.slug ? [{ slug: c.slug, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || speaker.name }] : [],
      );
      return { ok: false, reason: "needs-review", existing };
    }

    const slug = data.profile?.slug ?? null;
    const handle = (data.profile?.x_handle ?? "").replace(/^@/, "").toLowerCase() || null;
    if (!slug && !handle) return { ok: false, reason: "unresolvable" };

    // The same event, with the same properties, the engage picker's create hook
    // (useCreateNomineeFromWeb) fires: only when a row was really created.
    if (data.created) {
      captureEvent(ANALYTICS_EVENTS.webPeopleSearch.nomineeCreated, {
        surface: "nominate_flow",
        person_key: web.personKey,
        has_x_handle: Boolean(handle),
      });
    }

    // The web namespace is dropped: they are a real profile from here on, and
    // `web` is cleared so a retry cannot create them twice.
    return {
      ok: true,
      speaker: {
        ...speaker,
        key: slug ?? handle ?? speaker.key,
        slug,
        handle,
        profileId: data.profile?.id ?? null,
        web: undefined,
      },
    };
  } catch {
    return { ok: false, reason: "unresolvable" };
  }
}

export interface CommitInput {
  speaker: Speaker;
  show: Show;
  /** Empty or whitespace-only means "voted without saying why", not an error. */
  comment: string;
  user: { email?: string; first_name?: string; last_name?: string; username?: string } | null;
  /**
   * The public-name choice, when the caller has one to state.
   *
   * The pledge and boost takeovers do (AR-1, t123): ONE toggle governs the vote's
   * `is_public` and the money row's, so the two writes cannot disagree about the same
   * person's choice. Every other caller omits it and the chokepoint's own defaults
   * apply, which is the behaviour those callers already had.
   *
   * `syncExisting` asks the route to ALSO update an existing signature's listing to
   * match. That branch is VERIFIED-ONLY on the server (it changes a public record, so
   * it 401s a shallow session with "Verify your email before changing this vote's
   * public listing"). The pledge takeover sets it — its fan has just passed the OTP —
   * and the boost takeover must NOT: its fan is on the shallow tier by design, and
   * an existing vote's listing is not this write's to change (the same rule the
   * hooks' "existing vote = done, write nothing" branch already states).
   */
  listing?: { isPublic: boolean; displayName: string; syncExisting?: boolean };
}

/**
 * Cast the vote. Returns a reason rather than throwing, because every failure
 * here has a different thing for the UI to do: send them to sign in, tell them
 * the pairing cannot be voted for yet, or offer a retry.
 */
export async function commitVote({
  speaker,
  show,
  comment,
  user,
  listing,
}: CommitInput): Promise<CommitOutcome> {
  if (!user?.email) return { ok: false, reason: "needs-auth" };

  /*
   * A web pick becomes a real profile here, immediately before the vote, so a
   * fan who searched the web and committed gets the same outcome as one who
   * picked someone already on dLogos.
   */
  const ensured = await ensureProfile(speaker);
  if (!ensured.ok) return ensured;

  const identity = toUserIdentity(ensured.speaker);
  if (!identity) return { ok: false, reason: "unresolvable" };

  // The show already carries its real id; no slug lookup stands between the
  // fan and their vote any more.
  if (!show.id) return { ok: false, reason: "unresolvable" };
  // `image_url` MUST ride along: the chokepoint mints this nomination's share
  // cards from the target it is handed, draws the show plate from this field,
  // and uploads the result to a deterministic storage path that every later
  // render skips. Without it the plate is initials, permanently (BLD-2494).
  // Absent, never "": the renderer treats an empty string as "no artwork" too,
  // but the type says optional and the chokepoint spreads `?? undefined`.
  const podcast = {
    id: show.id,
    name: show.name,
    slug: show.slug,
    ...(show.imageUrl ? { image_url: show.imageUrl } : {}),
  } as Podcast;

  const trimmed = comment.trim();
  try {
    const result = await postNominationSignature(
      { speaker: identity, podcast },
      {
        email: user.email,
        first_name: user.first_name ?? undefined,
        last_name: user.last_name ?? undefined,
        username: user.username ?? undefined,
      },
      {
        comment: trimmed || undefined,
        ...(listing
          ? {
              isPublic: listing.isPublic,
              displayName: listing.displayName,
              ...(listing.syncExisting ? { syncExistingListing: true } : {}),
            }
          : {}),
      },
    );
    return { ok: true, result, speaker: ensured.speaker };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
