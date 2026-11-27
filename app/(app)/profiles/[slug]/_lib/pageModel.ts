import { cache } from "react";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import { NODE_TYPE_KOL } from "@/constants";
import { SITE_URL } from "@/lib/seo";
import { profileUrl } from "@/lib/seo/profileUrl";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { generateDisplayName } from "@/utils/utils";
import { resolveProfileViewKind, withProfileView } from "@/lib/profile/viewOverride";
import {
  SPEAKER_SECTION_REGISTRY,
  resolveSpeakerSections,
  type ResolvedSpeakerSection,
  type SpeakerSectionCanonicalId,
} from "@/lib/profile/sections";
import type { SearchParams, UrlState } from "@/app/_shared/lib/urlState";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { createProfileData, type ProfileData } from "./pageData";
import { startProfileReads } from "./firstWave";
import { loadProfile, type ProfileRow } from "./loaders";
import { BOARD_PAGE_SIZE } from "./loaders/speaker";

/**
 * EVERY PAGE-LEVEL DECISION, MADE ONCE, FROM THE URL AND CACHED READS ONLY.
 *
 * The model is request-free (docs/playbooks/page.md §2): built from the route's slug and the
 * cached gate, never from identity, cookies, headers, the device or the query string. That is
 * what lets a region that renders from it land in the saved page. Holes that need the viewer or
 * the live counts read them themselves (`liveModel.ts`); a URL that names another tab or page is
 * applied by the section's `SwapRegion` on hydration.
 *
 * ## One page, two views
 *
 * `view` is whether the person renders as a speaker or as a fan (`resolveProfileViewKind`, the
 * one reader). The saved page renders the DEFAULT view: the admin's `page_config.view_override`,
 * else `node_type`. A `?v=speaker|fan` naming the other view is a hole (`ForcedViewRegion`), which
 * builds this model with `forced` set.
 */

export type ProfileView = "speaker" | "fan";

/** Where the view came from, for analytics and the page doc's deviations. */
export type ProfileViewSource = "param" | "override" | "auto";

export type FanActivityTab = "activity" | "comments";

export interface ProfilePageModel extends UrlState {
  profile: ProfileRow;
  /** Set only inside the page's viewer holes (`viewerHoles.tsx`): who the viewer slots render for,
   *  and whether they dismissed the favorites prompt (the session's cookie). */
  viewer?: PageViewerIdentity & { favoritesPromptDismissed?: boolean };
  /** The slug segment in the URL, as routed (what Server Actions are bound to). */
  routeSlug: string;
  view: ProfileView;
  viewSource: ProfileViewSource;
  /** The cached reads (`pageData.ts`) — `await model.data.board(n)`. */
  data: ProfileData;

  /** `generateDisplayName` (custom title first) — the heading, the SEO title, the share card. */
  displayName: string;
  /** The X handle without "@", when there is one. */
  xHandle: string | null;
  /** The profile's slug — the one key this page links, favourites and opens the flow by. */
  identifier: string;

  /** Speaker view: the visible sections, in order (`resolveSpeakerSections`). Empty for the fan view. */
  sections: ResolvedSpeakerSection[];
  visible: (id: SpeakerSectionCanonicalId) => boolean;
  titleFor: (id: SpeakerSectionCanonicalId) => string | undefined;
  subtitleFor: (id: SpeakerSectionCanonicalId) => string | undefined;
  /** Nav pills after "Overview": every visible section with a nav label. */
  navSections: { id: SpeakerSectionCanonicalId; label: string }[];
  /** The board's first page (its "Load More" pages are swaps). */
  boardCount: number;

  /** The canonical path and URL for this profile: `/profiles/<slug>`. */
  canonicalHref: string;
  canonicalUrl: string;
  /** The deployment's site URL (`SITE_URL`), never the Host header. */
  origin: string;
  /**
   * "Vote for X", the board's Vote and the fan view's "Vote now": the nominate flow
   * with this profile already picked, returning here. A fan is votable like any
   * speaker (votes key on the profile slug), so the CTA must not open an empty picker.
   */
  voteHref: string;
  /** Where the flow returns to: this page, with `?v=` when the view was forced. */
  returnTo: string;

  /** Pledged money is shown on this deployment (`isPledgingUiHost(DEPLOYMENT_HOSTNAME)`, never the Host header). */
  pledgingUi: boolean;
}

/** The Pages route's legacy DOM ids → canonical ids (deep links), from the registry. */
export const PROFILE_SECTION_ALIASES: Record<string, string> = Object.fromEntries(
  Object.values(SPEAKER_SECTION_REGISTRY).flatMap((entry) => (entry.aliases ?? []).map((alias) => [alias, entry.id])),
);

/** Always the default (`{}`): a cached section renders its default tab and page. */
const DEFAULT_URL_STATE: SearchParams = Object.freeze({}) as SearchParams;

/** The view the saved page renders: the admin's override, else node_type. */
export function defaultViewOf(profile: ProfileRow): ProfileView {
  return resolveProfileViewKind(profile, null) === NODE_TYPE_KOL ? "speaker" : "fan";
}

export function buildProfilePageModel({
  profile,
  routeSlug,
  forced = null,
}: {
  profile: ProfileRow;
  /** The slug segment in the URL — this route's own path is built from it. */
  routeSlug: string;
  /** A `?v=` that names the view the default does not pick (the forced-view hole only). */
  forced?: ProfileView | null;
}): ProfilePageModel {
  const view = forced ?? defaultViewOf(profile);
  const override = profile.page_config?.view_override;
  const viewSource: ProfileViewSource = forced ? "param" : override === "speaker" || override === "fan" ? "override" : "auto";
  const pagePath = `/profiles/${encodeURIComponent(routeSlug)}`;
  const identifier = profile.slug ?? routeSlug;
  // A forced view survives the round trip through the flow.
  const returnTo = forced ? withProfileView(pagePath, view) : pagePath;

  const sections = view === "speaker" ? resolveSpeakerSections(profile.page_config?.sections) : [];
  const byId = new Map(sections.map((s) => [s.entry.id, s]));
  const canonicalHref = profileUrl(identifier);

  return {
    profile,
    routeSlug,
    view,
    viewSource,
    data: createProfileData(profile, routeSlug, forced),

    displayName: generateDisplayName(profile as never),
    xHandle: profile.x_handle?.replace(/^@/, "") || null,
    identifier,

    sections,
    visible: (id) => byId.has(id),
    titleFor: (id) => byId.get(id)?.title,
    subtitleFor: (id) => byId.get(id)?.subtitle,
    navSections: sections.flatMap(({ entry }) => (entry.nav ? [{ id: entry.id, label: entry.nav }] : [])),
    boardCount: BOARD_PAGE_SIZE,

    canonicalHref,
    canonicalUrl: `${SITE_URL}${canonicalHref}`,
    pagePath,
    searchParams: DEFAULT_URL_STATE,
    origin: SITE_URL,
    voteHref: nominateFlowHref({ entry: "nominate", guest: identifier, returnTo }),
    returnTo,

    pledgingUi: isPledgingUiHost(DEPLOYMENT_HOSTNAME),
  };
}

/**
 * The page model for a slug (and a forced view), built synchronously from the entity statement (the
 * gate), or null for a 404. Every region calls it with the slug it awaited inside its own boundary;
 * `cache()` builds it once per request, and the first call starts the request's one wave of reads
 * (`startProfileReads`), before the gate is awaited. Throws `profile_lookup_unavailable` when the gate
 * could not run: each region's error boundary renders its failed state, never a false 404.
 */
export const loadProfilePageModel = cache(async (slug: string, forced: ProfileView | null = null): Promise<ProfilePageModel | null> => {
  startProfileReads(slug);
  return loadProfileModelOnly(slug, forced);
});

/** The same model without the read wave: a section's Server Action draws one body and reads only
 *  what that body needs (a "Show more" reads its one page, not the whole first wave again). */
export const loadProfileModelOnly = cache(async (slug: string, forced: ProfileView | null = null): Promise<ProfilePageModel | null> => {
  const profile = await loadProfile(slug);
  if (!profile) return null;
  return buildProfilePageModel({ profile, routeSlug: slug, forced: forced === defaultViewOf(profile) ? null : forced });
});
