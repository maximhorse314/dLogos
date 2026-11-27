// lib/urlAliases/shareLink.ts
//
// The share link: the one /d/<alias> an entity is shared with (view
// `share_link_aliases`: the newest enabled admin alias, else the nomination's
// auto alias). Pure helpers only; the read lives in shareLinkClient.ts.

import { SITE_LABEL } from "@/lib/share-templates/shared/copy";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";

export interface ShareLink {
  alias: string;
  /** Absolute URL on the origin the link was built for. */
  url: string;
  /** What a share card prints: `dlogos.xyz/d/<alias>`. */
  label: string;
}

export type ShareLinkKind = ShareEntityRef["kind"];
const KINDS: readonly ShareLinkKind[] = ["nomination", "podcast", "speaker"];

/** The share platforms a guest share is recorded for (`nomination_shares.platform`'s CHECK). A saved image is not a share. */
export const RECORDED_SHARE_PLATFORMS = ["x", "facebook", "whatsapp", "telegram", "text", "native", "copy_link", "instagram", "threads"] as const;
export type RecordedSharePlatform = (typeof RECORDED_SHARE_PLATFORMS)[number];

export const DEFAULT_SHARE_ORIGIN = "https://dlogos.xyz";

export function shareLinkLabel(alias: string): string {
  return `${SITE_LABEL}/d/${alias}`;
}

export function shareLinkFromAlias(alias: string, origin: string = DEFAULT_SHARE_ORIGIN): ShareLink {
  return { alias, url: `${origin}/d/${alias}`, label: shareLinkLabel(alias) };
}

const norm = (v?: string | null): string => (v ?? "").trim().toLowerCase();

/** A cache and request key for a ref, or null when the ref lacks what its kind needs. */
export function shareLinkKey(ref: ShareEntityRef): string | null {
  const podcast = norm(ref.podcast);
  const profile = norm(ref.profile);
  if (ref.kind === "nomination" && (!podcast || !profile)) return null;
  if (ref.kind === "podcast" && !podcast) return null;
  if (ref.kind === "speaker" && !profile) return null;
  return `${ref.kind}~${ref.kind === "speaker" ? "" : podcast}~${ref.kind === "podcast" ? "" : profile}`;
}

export function parseShareLinkKey(key: string): ShareEntityRef | null {
  const parts = key.split("~");
  if (parts.length !== 3) return null;
  const [kind, podcast, profile] = parts;
  if (!(KINDS as readonly string[]).includes(kind)) return null;
  const ref: ShareEntityRef = { kind: kind as ShareLinkKind, podcast: podcast || null, profile: profile || null };
  // Round-trip, so a key that is not in canonical form is refused rather than
  // quietly answered under a different key.
  return shareLinkKey(ref) === key ? ref : null;
}

/** The entity's own page, per kind. Sub-pages (`/voices`, `/share`) are never rewritten. */
const ROOT_PAGE: Record<ShareLinkKind, RegExp> = {
  nomination: /^\/podcasts\/[^/]+\/guests\/[^/]+\/?$/,
  podcast: /^\/podcasts\/[^/]+\/?$/,
  speaker: /^\/profiles\/[^/]+\/?$/,
};

/**
 * `https://dlogos.xyz/podcasts/<p>/guests/<g>?ref=x` becomes `https://dlogos.xyz/d/<alias>?ref=x`.
 * The query survives because `/d/` passes it through its 307. Anything that is
 * not the entity's own page comes back unchanged.
 */
export function shortShareUrl(url: string, alias: string, kind: ShareLinkKind): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!ROOT_PAGE[kind].test(parsed.pathname)) return url;
  return `${parsed.origin}/d/${alias}${parsed.search}${parsed.hash}`;
}
