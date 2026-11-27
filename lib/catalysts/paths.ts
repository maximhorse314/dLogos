import { formatTwitterHandle, normalizeXHandle } from "@/utils/utils";
import { cleanShareSubject, type ShareImageRequest } from "@/lib/share-templates/registry";

/**
 * WHERE A CATALYST'S PAGE LIVES: `/c/<handle>` (bare, lowercase) for anyone with an X
 * handle, `/c/<profile slug>` for someone without one.
 *
 * The two never collide: X handles are letters, digits and underscores, and every
 * profile slug carries a hyphen. So an identifier with a hyphen is read as a slug and
 * anything else as a handle, which also means a slug-shaped string sitting in a
 * profile's handle column (g176) is never looked up as a handle from a catalyst URL.
 */
export const CATALYST_PATH_PREFIX = "/c/";

/** The query flag on the link we send the person: the page speaks to them and offers the claim. */
export const CATALYST_INVITE_PARAM = "claim";

/**
 * The nomination an invite link is about, `<podcast slug>/<nominee slug>`: the card leads with
 * it, and a dLogos admin who swaps the handle in the link gets a card made for the new person
 * on the same nomination (the page creates their invite, `PrepareCard`).
 */
export const CATALYST_NOMINATION_PARAM = "nom";

/**
 * Admins only: `?preview=champion` on an invite link shows what the person sees right after
 * championing it with X, without anyone signing in and without changing anything.
 */
export const CATALYST_PREVIEW_PARAM = "preview";
export const CATALYST_PREVIEW_CHAMPION = "champion";

const HANDLE_PATTERN = /^[a-z0-9_]{1,15}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

export interface CatalystIdentity {
  x_handle: string | null | undefined;
  slug: string | null | undefined;
}

export function catalystIdentifierOf(profile: CatalystIdentity): string | null {
  const handle = normalizeXHandle(profile.x_handle);
  if (handle && HANDLE_PATTERN.test(handle)) return handle;
  return profile.slug || null;
}

export function catalystPath(profile: CatalystIdentity): string | null {
  const id = catalystIdentifierOf(profile);
  return id ? `${CATALYST_PATH_PREFIX}${id}` : null;
}

export interface CatalystNominationRef {
  podcastSlug: string;
  guestSlug: string;
}

const PART_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `lex-fridman-podcast/sam-altman-d3a002` (as the link carries it, slash unencoded). */
export function catalystNominationParam(ref: CatalystNominationRef): string {
  return `${ref.podcastSlug}/${ref.guestSlug}`;
}

export function parseCatalystNominationParam(raw: string | string[] | null | undefined): CatalystNominationRef | null {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  if (!value || value.length > 200) return null;
  const [podcastSlug, guestSlug, ...rest] = value.split("/");
  if (rest.length || !podcastSlug || !guestSlug) return null;
  return PART_PATTERN.test(podcastSlug) && PART_PATTERN.test(guestSlug) ? { podcastSlug, guestSlug } : null;
}

/** `/c/<id>?claim`, or `/c/<id>?claim&nom=<show>/<guest>` naming the nomination it is about. */
export function catalystInvitePath(profile: CatalystIdentity, nomination?: CatalystNominationRef | null): string | null {
  const path = catalystPath(profile);
  if (!path) return null;
  return nomination
    ? `${path}?${CATALYST_INVITE_PARAM}&${CATALYST_NOMINATION_PARAM}=${catalystNominationParam(nomination)}`
    : `${path}?${CATALYST_INVITE_PARAM}`;
}

export type ParsedCatalystIdentifier = { kind: "handle"; handle: string } | { kind: "slug"; slug: string };

export function parseCatalystIdentifier(raw: string | null | undefined): ParsedCatalystIdentifier | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value || value.length > 64) return null;
  if (value.includes("-")) return SLUG_PATTERN.test(value) ? { kind: "slug", slug: value } : null;
  if (!HANDLE_PATTERN.test(value)) return null;
  return { kind: "handle", handle: formatTwitterHandle(value)! };
}

/**
 * Their card in the share-image registry (`nomination.catalyst-card`): the page's og:image and the
 * file they save. Addressed by identities only: the nomination by its slugs, the catalyst by their
 * profile slug. Null without either.
 */
export function catalystCardRequest(catalystSlug: string | null | undefined, nomination: CatalystNominationRef | null): ShareImageRequest<"nomination"> | null {
  const param = cleanShareSubject(catalystSlug);
  if (!param || !nomination) return null;
  return { ref: { page: "nomination", ids: { podcast: nomination.podcastSlug, person: nomination.guestSlug } }, image: "nomination.catalyst-card", param };
}
