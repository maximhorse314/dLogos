import { getFEAccessToken } from "@/utils/auth";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { trackMetaPixelEvent } from "@/utils/metaPixel";
import { NOMINATION_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { announceVoteCast, voteCastOf, type SignatureTarget } from "@/lib/nomination/voteCastEvent";
import { shareLinkFromAlias } from "@/lib/urlAliases/shareLink";
import { primeShareLink } from "@/lib/urlAliases/shareLinkClient";
import type { UserIdentity } from "@/interfaces/petition";
import { readAttribution, referrerCodeOf } from "@/lib/attribution";

export type { SignatureTarget } from "@/lib/nomination/voteCastEvent";

export interface SignatureUserInfo {
  email: string;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export type SignatureRunStatus = "pending" | "success" | "error";

/**
 * The canonical posting identifier for a speaker: prefer the profile slug
 * (works for X-less nominees too); fall back to the bare, lowercased handle
 * (stripped of a leading '@') for legacy targets that carry only x_handle.
 * Single source of truth for this derivation — callers (EngageProvider,
 * TestVotePicker) import this instead of re-deriving the same expression.
 */
export function speakerIdentifier(speaker: UserIdentity): string | null {
  return (
    speaker.slug ??
    (speaker.x_handle ? speaker.x_handle.replace(/^@/, "").toLowerCase() : null)
  );
}

// Hard timeout so the request can't hang the thank-you overlay forever.
const REQUEST_TIMEOUT_MS = 8000;
// Minimum confetti hold so the overlay feels intentional rather than flashing.
// Exported so the optimistic (no-POST-yet) vote-confirm flow can reproduce the
// same visual rhythm without actually calling the network.
export const MIN_HOLD_MS = 2000;

export interface SignaturePostData {
  id: string;
  invite_code: string;
  first_name: string;
  signature_number: number;
}

export interface SignaturePostResult {
  // True when the server reported the user already had a signature for
  // this combo (HTTP 409, or 4xx with `already_signed` in the body). Lets
  // the caller skip the celebratory confetti and jump straight to the next
  // step rather than holding a thank-you overlay over a no-op POST.
  alreadySigned: boolean;
  // Server's signature record (or the existing one when alreadySigned).
  // Callers use this to set local hasSigned state immediately rather than
  // waiting on SWR revalidation + signer_id match.
  signature?: SignaturePostData;
}

export interface SignatureRequestOptions {
  /** Defaults to true (unchanged behavior for every existing caller). */
  isPublic?: boolean;
  comment?: string;
  /** Override the default `"{first_name} ({username})"` display-name
   *  derivation — e.g. NominationSignForm's own "Jane D." / "Anonymous"
   *  convention tied to its is_public toggle. */
  displayName?: string;
  /** Pledge-only: keep an existing vote's listing aligned after deep auth proves ownership. */
  syncExistingListing?: boolean;
  /** Where the vote was cast (e.g. "spin"), sent on the vote's analytics event. Absent = unchanged event. */
  surface?: string;
}

export async function postNominationSignature(
  target: SignatureTarget,
  user: SignatureUserInfo,
  requestOpts?: SignatureRequestOptions,
): Promise<SignaturePostResult> {
  const identifier = speakerIdentifier(target.speaker);
  const podcastId = target.podcast.id;
  if (!identifier || !podcastId) throw new Error("Missing podcast id or speaker identifier");

  // The signatures POST endpoint does not require auth — withApiSecurity is
  // configured without requireAuth. Treat a missing FE access token as
  // non-fatal so a soft-signed user whose Supabase session is null AND whose
  // custom-JWT mint fails (e.g. local /api/v2/generate-jwt env issues) can
  // still cast a vote. Throwing here silently dropped the entire vote path.
  let accessToken: string | null = null;
  try {
    accessToken = await getFEAccessToken();
  } catch {
    accessToken = null;
  }

  // Credit the sharer whose link brought the fan in. Read from the tab's recorded
  // landing, not this page's URL: votes are cast on /nominate, which never carries
  // `?ref=`. A ref the API would refuse is left off so it cannot cost the vote.
  const referrerCode = referrerCodeOf(readAttribution());

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(
      `/api/v2/podcasts/${podcastId}/nominations/${identifier}/signatures`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        },
        body: JSON.stringify({
          first_name: user.first_name || "Supporter",
          last_name: user.last_name || "",
          email: user.email,
          display_name: requestOpts?.displayName ?? (user.first_name || user.username || "Supporter"),
          is_public: requestOpts?.isPublic ?? true,
          ...(requestOpts?.syncExistingListing ? { sync_existing_listing: true } : {}),
          ...(requestOpts?.comment ? { comment: requestOpts.comment } : {}),
          ...(referrerCode ? { referrer_code: referrerCode } : {}),
        }),
        signal: controller.signal,
      },
    );

    let alreadySigned = response.status === 409;
    let body: Record<string, unknown> | null = null;

    // Some installations surface "already_signed" as a 4xx with that flag
    // in the body instead of a clean 409.
    if (!response.ok && response.status !== 409) {
      const errBody = await response.json().catch(() => ({}));
      if (errBody?.data?.already_signed) {
        alreadySigned = true;
        body = errBody;
      } else {
        throw new Error(errBody?.message || errBody?.error || `Vote failed (${response.status})`);
      }
    } else {
      body = await response.json().catch(() => null);
    }

    // Server returns either { data: { signature: {...} } } for new rows or
    // { data: { id, invite_code, ..., already_signed: true } } for existing
    // ones. Normalize both into a single shape so callers can set local
    // hasSigned state without another round-trip.
    const data = (body && typeof body === "object" ? (body as { data?: unknown }).data : null) as
      | { signature?: Partial<SignaturePostData>; id?: string; invite_code?: string; first_name?: string; signature_number?: number }
      | null;
    let signature: SignaturePostData | undefined;
    if (data?.signature?.id && data.signature.invite_code) {
      signature = {
        id: data.signature.id,
        invite_code: data.signature.invite_code,
        first_name: data.signature.first_name ?? user.first_name ?? "",
        signature_number: data.signature.signature_number ?? 0,
      };
    } else if (data?.id && data.invite_code) {
      signature = {
        id: data.id,
        invite_code: data.invite_code,
        first_name: data.first_name ?? user.first_name ?? "",
        signature_number: data.signature_number ?? 0,
      };
    }

    // The nomination's /d/ link (a first vote's was minted inside the insert).
    // Seeded under every ref a share button can build for this pair, so the
    // share step right after the vote sends the short link at once.
    const shareAlias = (data as { share_alias?: string | null } | null)?.share_alias ?? null;
    if (shareAlias && typeof window !== "undefined") {
      const link = shareLinkFromAlias(shareAlias, window.location.origin);
      const podcastRefs = [podcastId, target.podcast.slug].filter((v): v is string => !!v);
      const profileRefs = [
        target.speaker.id,
        target.speaker.slug,
        target.speaker.x_handle ? `@${target.speaker.x_handle.replace(/^@/, "")}` : null,
      ].filter((v): v is string => !!v);
      for (const podcast of podcastRefs) {
        for (const profile of profileRefs) primeShareLink({ kind: "nomination", podcast, profile }, link);
      }
    }

    captureEvent(ANALYTICS_EVENTS.engage.quickVoteCreated, {
      podcast_id: podcastId,
      // Primary grouping key going forward (BLD-2242) — identifier is
      // already slug-first (see speakerIdentifier above), so this lines up
      // with historical events that were captured under the `x_handle` key
      // with this same value. Genuine x_handle now captured separately,
      // only when the profile actually has one.
      nominee_slug: identifier,
      ...(target.speaker.x_handle ? { x_handle: target.speaker.x_handle } : {}),
      ...(target.speaker.discovery_source ? { source: target.speaker.discovery_source } : {}),
      ...(requestOpts?.surface ? { surface: requestOpts.surface } : {}),
    });
    // Meta Pixel: count a genuine new vote as a Lead. Skip already-signed
    // no-ops so repeat clicks don't inflate ad conversion data.
    if (!alreadySigned) {
      trackMetaPixelEvent("Lead", {
        content_name: identifier,
        content_category: "nomination_vote",
        podcast_id: podcastId,
      });
      // The server auto-favorites a new vote in the background, so mounted
      // favorites lists (sidebar, profile shelf) have no way to know they went
      // stale. Announce it here — the one chokepoint every vote CTA goes
      // through — rather than per button.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(NOMINATION_FAVORITES_UPDATED_EVENT));
      }
      // And tell any board on the page, so the fan sees the vote land on it now rather than at its next refetch.
      announceVoteCast(voteCastOf(target));
    }
    return { alreadySigned, signature };
  } finally {
    clearTimeout(timeoutId);
  }
}

interface RunSignatureOptions {
  setStatus: (status: SignatureRunStatus) => void;
  // Override the default 2s minimum hold (e.g. set 0 in tests).
  minHoldMs?: number;
  // Fires when the server reports the user already had a signature for this
  // combo (HTTP 409 or `already_signed` body flag). Lets the caller surface a
  // distinct toast instead of celebratory confetti when the request was a
  // no-op on the server side.
  onAlreadySigned?: () => void;
}

export interface RunSignatureResult {
  success: boolean;
  alreadySigned: boolean;
  signature?: SignaturePostData;
}

/**
 * POST a signature with status transitions tied to the request's lifecycle.
 *
 * Flips status to "pending" immediately so the thank-you overlay paints
 * within a frame of the call (no waiting on the network round-trip first).
 * Then:
 *   - New vote: holds "pending" for at least `minHoldMs` so the confetti
 *     doesn't flash, then "success".
 *   - Already-signed (server-detected 409): drops "pending" the moment the
 *     POST returns — no min hold. The user has voted before, so the brief
 *     confetti gets out of the way as fast as the network allows rather
 *     than parking the user on a celebratory overlay for 2 s over a no-op.
 *   - Network / other failure: "error". Caller surfaces a toast.
 *
 * Returns true on success (including already-signed), false on error.
 */
export async function runSignaturePost(
  target: SignatureTarget,
  user: SignatureUserInfo,
  options: RunSignatureOptions,
): Promise<RunSignatureResult> {
  const { setStatus, minHoldMs = MIN_HOLD_MS, onAlreadySigned } = options;
  setStatus("pending");
  const startedAt = Date.now();
  let alreadySigned = false;
  let signature: SignaturePostData | undefined;
  let success = true;
  try {
    const result = await postNominationSignature(target, user);
    alreadySigned = result.alreadySigned;
    signature = result.signature;
  } catch (e) {
    console.error("[runSignaturePost] Vote failed:", e);
    success = false;
  }
  if (!success) {
    setStatus("error");
    return { success: false, alreadySigned: false };
  }
  if (alreadySigned) {
    onAlreadySigned?.();
    setStatus("success");
    return { success: true, alreadySigned, signature };
  }
  const remaining = Math.max(0, minHoldMs - (Date.now() - startedAt));
  if (remaining > 0) {
    await new Promise((r) => setTimeout(r, remaining));
  }
  setStatus("success");
  return { success: true, alreadySigned, signature };
}
