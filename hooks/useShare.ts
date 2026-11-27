import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import posthog from "posthog-js";
import { captureEvent } from "@/utils/analytics";
import { getUserInfo } from "@/utils/userStorage";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { RECORDED_SHARE_PLATFORMS, shareLinkKey, shortShareUrl, type RecordedSharePlatform } from "@/lib/urlAliases/shareLink";
import { readShareLink, requestShareLink } from "@/lib/urlAliases/shareLinkClient";
import { useShareLink } from "@/hooks/useShareLink";
import { recordShareAction } from "@/app/_shared/share/shareLinkActions";

/**
 * THE share chokepoint — the single way to share anything in the app, and the
 * single source of truth for the `share_v1:` PostHog taxonomy.
 *
 * `useShare(...)` gives you `share(platform)`, which:
 *   1. performs the platform action (open the X/FB/WhatsApp intent, copy the
 *      link, or invoke the native sheet), and
 *   2. fires the canonical `share_v1:*` event for the bound `ShareTarget`, and
 *   3. (guest shares only) persists a durable `nomination_shares` row.
 * All three happen together, so a share cannot occur without tracking — there is
 * no "remembered to add capture" step, and no second event name can sprout for
 * the same action.
 *
 *   share_v1:guest_share    — a guest / nominee (a person nominated on a podcast)
 *   share_v1:podcast_share  — a podcast
 *   share_v1:profile_share  — a speaker or fan profile
 *   share_v1:content_share  — generic content (topic, episode, moment, media, blog, …)
 *
 * Components MUST share through this — never hand-roll `window.open(<intent>)` /
 * `navigator.share()` / clipboard-copy-to-share, and never call `captureEvent`
 * with a `share_v1:*` name directly. See docs/features/analytics/playbook.md → "capture at a chokepoint, not per trigger".
 *
 * @example
 *   const { share, copied, canNativeShare } = useShare({
 *     target: { kind: "guest", podcastId, nomineeProfileId, nomineeSlug, nomineeName, voteCount },
 *     surface: "rally_step",
 *     url: shareUrl,
 *     text: shareMessage,
 *   });
 *   <button onClick={() => share("x")}>Share on X</button>
 *   <button onClick={() => share("copy_link")}>{copied ? "Copied" : "Copy link"}</button>
 */

export type SharePlatform =
  | "x"
  | "facebook"
  | "whatsapp"
  | "telegram"
  | "text"
  | "native"
  | "copy_link"
  | "instagram"
  | "threads"
  | "linkedin"
  | "reddit"
  | "email"
  | "messenger"
  // Saving the card image to the device. The caller writes the file (the hook
  // never holds the image); `share("download")` records it once it is saved.
  | "download";

/** Where the share fired from (PostHog `surface`). Free-form; keep values
 *  snake_case and stable so breakdowns stay clean. */
export type ShareSurface = string;

/**
 * The entity being shared. Describe it once; the chokepoint routes it to the
 * right `share_v1:*` event — callers never name an event.
 */
export type ShareTarget =
  | { kind: "podcast"; podcastId: string; podcastName?: string; podcastSlug?: string }
  | {
      kind: "guest";
      podcastId: string;
      /**
       * Canonical grouping key going forward (BLD-2242) — every profile has
       * one, unlike x_handle. Callers that already resolve the nominee's
       * profile should always pass it; only surfaces with just a bare handle
       * in scope (tracked as a follow-up) omit it.
       */
      nomineeSlug?: string;
      /** Captured when available — no longer the primary grouping key. */
      nomineeXHandle?: string;
      podcastName?: string;
      podcastSlug?: string;
      nomineeProfileId?: string;
      nomineeName?: string;
      voteCount?: number;
      /** Sharer's invite code, embedded as ?ref= for referral attribution. */
      inviteCode?: string;
      boostAmountCents?: number;
    }
  | { kind: "profile"; profileType: "speaker" | "fan"; profileId?: string; profileSlug?: string; xHandle?: string }
  | {
      kind: "content";
      /** "topic" | "question" | "episode" | "moment" | "clip" | "claim" | "blog" | … */
      contentType: string;
      contentId?: string;
      contentSlug?: string;
      title?: string;
      url?: string;
    };

/**
 * Which share link a target is shared with: the page's podcast and its person by
 * profile id, else slug (never the X handle). Fans and content have none.
 */
export function shareLinkRefFor(target: ShareTarget): ShareEntityRef | null {
  switch (target.kind) {
    case "guest": {
      const profile = target.nomineeProfileId ?? target.nomineeSlug;
      return target.podcastId && profile ? { kind: "nomination", podcast: target.podcastId, profile } : null;
    }
    case "podcast":
      return target.podcastId ? { kind: "podcast", podcast: target.podcastId } : null;
    case "profile": {
      if (target.profileType !== "speaker") return null;
      const profile = target.profileId ?? target.profileSlug;
      return profile ? { kind: "speaker", profile } : null;
    }
    default:
      return null;
  }
}

/**
 * The non-hook half of the link lookup, for callers that share through
 * `runShare` directly (the App Router's delegated share buttons). Reads the
 * cache synchronously so a popup stays inside the click; an unknown link is
 * asked for and the page URL goes out this time.
 */
export function resolveShareUrl(target: ShareTarget, url: string): { url: string; linkType: ShareLinkType } {
  const ref = shareLinkRefFor(target);
  const key = ref ? shareLinkKey(ref) : null;
  const link = key ? readShareLink(key) : undefined;
  if (ref && link === undefined) requestShareLink(ref);
  const shared = ref && link ? shortShareUrl(url, link.alias, ref.kind) : url;
  return { url: shared, linkType: shared === url ? "full" : "short" };
}

/** Warm the cache for a target before its button is clicked. */
export function warmShareLink(target: ShareTarget): void {
  const ref = shareLinkRefFor(target);
  if (ref) requestShareLink(ref);
}

/** Which link a share sent: the entity's `/d/` link, or the page URL it was given. */
export type ShareLinkType = "short" | "full";

// ── analytics dispatch ──────────────────────────────────────────────────────

function signedIn(): boolean {
  try {
    return !!getUserInfo()?.id;
  } catch {
    return false;
  }
}

/** Drop undefined keys so PostHog breakdowns aren't polluted with empty props. */
function clean(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Fire the canonical `share_v1:*` event for a target (+ persist guest shares). */
function recordForTarget(
  target: ShareTarget,
  platform: SharePlatform,
  surface: ShareSurface,
  extra: Record<string, unknown> | undefined,
  linkType: ShareLinkType,
): void {
  switch (target.kind) {
    case "guest":
      captureEvent(
        ANALYTICS_EVENTS.share.guest,
        clean({
          podcast_id: target.podcastId,
          podcast_name: target.podcastName,
          podcast_slug: target.podcastSlug,
          nominee_profile_id: target.nomineeProfileId,
          // Primary grouping key going forward (BLD-2242) — nominee_x_handle
          // stays alongside it, captured only when available.
          nominee_slug: target.nomineeSlug,
          nominee_x_handle: target.nomineeXHandle,
          nominee_name: target.nomineeName,
          vote_count: target.voteCount,
          invite_code: target.inviteCode,
          boost_amount_cents: target.boostAmountCents,
          platform,
          surface,
          link_type: linkType,
          signed_in: signedIn(),
          ...extra,
        }),
      );
      // Keyed by the nominee's profile (id, else slug). A saved image is not a
      // posted share, and nomination_shares' platform CHECK admits only some
      // platforms (a "download" or "linkedin" is captured, not recorded).
      {
        const nominee = target.nomineeProfileId ?? target.nomineeSlug;
        if (nominee && (RECORDED_SHARE_PLATFORMS as readonly string[]).includes(platform)) {
          void persistGuestShare(target.podcastId, nominee, platform as RecordedSharePlatform);
        }
      }
      return;
    case "podcast":
      captureEvent(
        ANALYTICS_EVENTS.share.podcast,
        clean({
          podcast_id: target.podcastId,
          podcast_name: target.podcastName,
          podcast_slug: target.podcastSlug,
          platform,
          surface,
          link_type: linkType,
          signed_in: signedIn(),
        }),
      );
      return;
    case "profile":
      captureEvent(
        ANALYTICS_EVENTS.share.profile,
        clean({
          profile_type: target.profileType,
          profile_id: target.profileId,
          profile_slug: target.profileSlug,
          x_handle: target.xHandle,
          platform,
          surface,
          link_type: linkType,
          signed_in: signedIn(),
        }),
      );
      return;
    case "content":
      captureEvent(
        ANALYTICS_EVENTS.share.content,
        clean({
          content_type: target.contentType,
          content_id: target.contentId,
          content_slug: target.contentSlug,
          title: target.title ?? (extra?.title as string | undefined),
          url: target.url,
          platform,
          surface,
          link_type: linkType,
          signed_in: signedIn(),
        }),
      );
      return;
  }
}

// ── durable guest-share record ──────────────────────────────────────────────
// Powers the on-page share count + referral attribution (`recordShareAction`,
// `services/shareLinks` `recordShare`). A signed-in sharer is their profile (the
// identity cookie, read on the server); a signed-out one falls back to the email
// they gave or their analytics id. Fire-and-forget: a failed write never blocks
// the share.
//
// NOTE: `nomination_shares` is an event log keyed by (sharer, nomination,
// platform); a repeat is not a new row, and the action is rate-limited.

async function persistGuestShare(podcastId: string, nominee: string, platform: RecordedSharePlatform): Promise<void> {
  try {
    const info = (() => {
      try {
        return getUserInfo();
      } catch {
        return null;
      }
    })();
    let anonId: string | undefined;
    try {
      anonId = posthog?.get_distinct_id?.();
    } catch {
      /* posthog blocked */
    }
    await recordShareAction({ podcastId, nominee, platform, sharerEmail: info?.email ?? null, anonId: anonId ?? null });
  } catch {
    /* never block sharing on a tracking failure */
  }
}

// ── mechanics ───────────────────────────────────────────────────────────────

const enc = encodeURIComponent;
const withUrl = (text: string | undefined, url: string) => (text ? `${text}\n\n${url}` : url);

function openWin(href: string): void {
  if (typeof window !== "undefined") window.open(href, "_blank", "noopener,noreferrer");
}

function canNativeShareNow(): boolean {
  return typeof navigator !== "undefined" && !!navigator.share;
}

export interface RunShareInput {
  platform: SharePlatform;
  url: string;
  text?: string;
  title?: string;
  target: ShareTarget;
  surface: ShareSurface;
  extra?: Record<string, unknown>;
  linkType: ShareLinkType;
}

/** Perform the share + record it. `completed` is false only when the native
 *  sheet was dismissed (no event fires then). Exported as the non-hook half of
 *  the chokepoint for callers that can't hold a hook per button (the App Router
 *  nomination page delegates every share control to one listener); same
 *  action, same `share_v1:*` event, same guest-share row. */
export async function runShare(input: RunShareInput): Promise<{ copied: boolean; completed: boolean }> {
  const { platform, url, text, title, target, surface, extra, linkType } = input;
  let copied = false;

  try {
    switch (platform) {
      case "x":
        openWin(`https://x.com/intent/post?text=${enc(withUrl(text, url))}`);
        break;
      case "facebook":
        // FB's web sharer ignores text — copy the message for the compose box,
        // then open the sharer on the URL.
        if (text) {
          try {
            await navigator.clipboard?.writeText(withUrl(text, url));
          } catch {
            /* clipboard unavailable */
          }
        }
        openWin(`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`);
        break;
      case "whatsapp":
        openWin(`https://wa.me/?text=${enc(withUrl(text, url))}`);
        break;
      case "telegram":
        openWin(`https://t.me/share/url?url=${enc(url)}&text=${enc(text ?? "")}`);
        break;
      case "linkedin":
        openWin(`https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`);
        break;
      case "threads":
        openWin(`https://www.threads.net/intent/post?text=${enc(withUrl(text, url))}`);
        break;
      case "reddit":
        // Reddit's submit page takes a link and a title; the message is the title.
        openWin(`https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text ?? title ?? "")}`);
        break;
      case "email":
        if (typeof window !== "undefined")
          window.location.href = `mailto:?subject=${enc(title ?? "")}&body=${enc(withUrl(text, url))}`;
        break;
      case "text":
        if (typeof window !== "undefined") window.location.href = `sms:?body=${enc(withUrl(text, url))}`;
        break;
      case "instagram":
        // No web intent — copy the message and open Instagram so the user can paste.
        try {
          await navigator.clipboard?.writeText(withUrl(text, url));
        } catch {
          /* clipboard unavailable */
        }
        openWin("https://www.instagram.com/");
        break;
      case "messenger":
        openWin(`https://www.facebook.com/dialog/send?link=${enc(url)}&redirect_uri=${enc(url)}`);
        break;
      case "copy_link":
        await navigator.clipboard.writeText(url);
        copied = true;
        break;
      case "native":
        // A dismissed native sheet throws AbortError → handled below (no event).
        await navigator.share({ title, text, url });
        break;
      case "download":
        // Nothing to perform: the caller has already saved the file.
        break;
    }
  } catch (err) {
    if (platform === "native") return { copied: false, completed: false };
    if ((err as Error)?.name === "AbortError") return { copied, completed: false };
  }

  recordForTarget(target, platform, surface, extra, linkType);
  return { copied, completed: true };
}

// ── the hook ────────────────────────────────────────────────────────────────

export interface UseShareArgs {
  target: ShareTarget;
  surface: ShareSurface;
  /** Canonical URL being shared (already carries any ?t=/?ref= params). */
  url: string;
  /** Share message WITHOUT the URL — appended per platform. */
  text?: string;
  /** Title for the native share sheet / email subject. */
  title?: string;
}

export interface UseShareResult {
  share: (platform: SharePlatform, extra?: Record<string, unknown>) => Promise<void>;
  /** Briefly true after a successful copy_link (for "Copied" button states). */
  copied: boolean;
  /** Whether the native share sheet is available (resolved post-mount, SSR-safe). */
  canNativeShare: boolean;
}

const noopSubscribe = () => () => {};
const noNativeShareOnServer = () => false;

export function useShare(args: UseShareArgs): UseShareResult {
  // The entity's /d/ link, looked up from the target the caller already passes,
  // so no share button has to know it exists. Null means share the page URL.
  const linkRef = shareLinkRefFor(args.target);
  const link = useShareLink(linkRef);
  const linkNow = link && linkRef ? { alias: link.alias, kind: linkRef.kind } : null;

  // Keep the latest args + link in a ref so `share` has a stable identity but
  // fresh data — callers pass inline objects that change every render. Written
  // after commit (refs are not touched during render); `share` only runs from
  // events, which always come after it.
  const latest = useRef({ args, linkNow });
  useLayoutEffect(() => {
    latest.current = { args, linkNow };
  });

  const [copied, setCopied] = useState(false);
  // False on the server and through hydration (no SSR/CSR mismatch), the real
  // answer on the client after that.
  const canNativeShare = useSyncExternalStore(noopSubscribe, canNativeShareNow, noNativeShareOnServer);

  const share = useCallback(async (platform: SharePlatform, extra?: Record<string, unknown>) => {
    const { args: a, linkNow: l } = latest.current;
    const url = l ? shortShareUrl(a.url, l.alias, l.kind) : a.url;
    const res = await runShare({
      platform,
      url,
      text: a.text,
      title: a.title,
      target: a.target,
      surface: a.surface,
      extra,
      linkType: url === a.url ? "full" : "short",
    });
    if (res.copied) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, []);

  return { share, copied, canNativeShare };
}
