import { getAvatarImageUrl } from "@/utils/utils";
import {
  FEATURED_DOMAINS,
  categoryDomainOf,
  normalizeCategorySlugs,
} from "@/constants/categories";
import { POWERED_BY_FOOTER } from "@/lib/share/shareMessageUtils";
import { img, artThumb } from "@/lib/landing/imageUrls";
import type { RailTab } from "./logic";
import type { NominationCustomCard } from "./shareCard";

/**
 * The live data layer for the two rails, replacing the frozen 2026-07-31
 * snapshot the prototype was built on.
 *
 * Every endpoint here is one the PRODUCTION picker already reads
 * (components/engage/TestVotePicker.tsx): this flow is replacing that picker,
 * so it consumes the same endpoints rather than growing a second speaker
 * search. What differs is the data layer, not the source — new fetching goes
 * through TanStack Query per CLAUDE.md, and TestVotePicker's SWR calls die
 * with it at cutover.
 *
 * The one idea this module exists to enforce: A COUNT WE WERE NOT GIVEN IS
 * `null`, NEVER `0`. The defaults endpoints return per-speaker and per-show
 * totals; the SEARCH endpoints return identity only. If a searched person's
 * unknown vote count collapsed to zero, the rail would state that a real
 * person has no open nominations, which is a claim about them we have not
 * checked. `null` means "not known from this source" and renders as no caption
 * at all.
 */

/** A speaker as either endpoint can describe one. */
export interface LiveSpeaker {
  /** Stable identity for React keys, favourites and the vote write. Slug-first
   *  (d10): every profile has one, and an X-less speaker has no handle. */
  key: string;
  /** profiles.slug, the canonical identifier. */
  slug: string | null;
  /**
   * profiles.id, when the row that built this speaker carried one.
   *
   * Carried for the money path only: the beneficiary read and the pledge stats
   * are keyed on `nominee_profile_id` (S9), and keying them on the handle is
   * exactly how an X-less nominee ends up reading the whole show's total as
   * their own. Optional and never used for identity — `key` stays slug-first
   * (d10), so React keys, favourites and the vote write are untouched.
   */
  profileId?: string | null;
  /** Bare handle, no "@". Null for an X-less speaker — a legacy fallback only. */
  handle: string | null;
  name: string;
  shortName: string;
  /** Ready to render, or "" when there is no usable photo. */
  imageUrl: string;
  /** Distinct podcasts they have an open nomination on. null = not known. */
  openCount: number | null;
  /** Signatures across everything open for them. null = not known. */
  totalVotes: number | null;
  /**
   * Present ONLY for a speaker picked out of web search, and it is what makes
   * them votable: the creation endpoint takes a (search_id, person_key) pair and
   * re-reads the cached result server-side rather than trusting a
   * client-supplied person. Absent for everyone already on dLogos.
   */
  web?: { searchId: string; personKey: string };
  /**
   * Canonical registry domains, from the profile's real stored categories —
   * the show rail's `domains` for people. Optional rather than required
   * because logic.ts builds web picks without it and this round cannot touch
   * that file; absent reads as "none we recognise", same as empty.
   */
  domains?: string[];
}

/** A show as either endpoint can describe one. */
export interface LiveShow {
  key: string;
  slug: string;
  /** The podcast UUID. The vote write needs this, which is why the old
   *  slug -> UUID bridge in commit.ts can go. */
  id: string | null;
  /**
   * `page_config.pledge_amounts`, when the row that built this show carried it.
   *
   * Threaded so the pledge takeover offers THIS podcast's presets rather than a
   * default ladder: the field already steers `PhaseOnePledgeFlow`, and a takeover
   * ignoring it would quietly change the amounts a show has configured. Absent
   * means "not told", and the takeover falls back to the shared default.
   */
  pledgeAmounts?: number[] | null;
  name: string;
  imageUrl: string;
  /** Whole-catalogue totals. null = not known from this source. */
  totals: { nominations: number | null; votes: number | null } | null;
  /** Canonical registry domains this show belongs to, from its real stored
   *  categories. Empty when it has none we recognise. */
  domains: string[];
}

/**
 * The category filter's options: registry DOMAINS, not the 75 leaf slugs.
 *
 * Seven broad buckets is the same call the browse pages made — at rail scale
 * the leaf registry is far too sparse to filter by, and most shows carry two
 * or three leaves that ladder up to one domain anyway.
 */
export const CATEGORY_OPTIONS: { id: string; label: string }[] = FEATURED_DOMAINS.map((d) => ({
  id: d,
  label: d,
}));

/**
 * A show's domains, from the categories the row actually carries.
 *
 * The stored values are DIRTY: a mix of canonical slugs, display LABELS
 * written where slugs belong ("Artificial Intelligence", "Film & Media"), and
 * values that were never in the registry at all ("comedy", "true crime").
 * normalizeCategorySlugs resolves the first two and DROPS the third, because
 * mapping an off-registry value onto a near-miss slug would misfile the show —
 * worse than not filing it. So a show can legitimately come back with no
 * domains, and it simply does not appear under any pill.
 */
export function showDomains(rawCategories: unknown): string[] {
  const list = Array.isArray(rawCategories) ? (rawCategories as string[]) : [];
  const domains = normalizeCategorySlugs(list)
    .map(categoryDomainOf)
    .filter((d): d is string => d !== null);
  return Array.from(new Set(domains));
}

/**
 * A speaker's domains, through the SAME rescue as the shows: profiles.categories
 * holds the same dirty mix of slugs and labels podcasts.categories does, and a
 * second normalizer would be exactly the parallel-table divergence the DRY rule
 * forbids. Coverage on prod is currently ZERO (measured — every top row carries
 * an empty array), so this mostly returns [] until the taxonomy seeding
 * backfill runs; the pill has to be sane against that, and it is: no domains,
 * no match, the rail's ordinary empty state. Not a bug — missing data.
 */
export const speakerDomains = showDomains;

/** Does this row belong under the selected pill? No pill selected matches all.
 *  Takes either rail's rows: a speaker with no `domains` yet matches nothing. */
export function matchesDomain(row: { domains?: string[] }, domain: string | null): boolean {
  if (!domain) return true;
  return (row.domains ?? []).includes(domain);
}

/**
 * A speaker photo takes TWO steps and a show's takes ONE, and they are not
 * interchangeable (the g66/g67 class).
 *
 * profiles.image_url is very often a BARE FILENAME rather than a URL, so it
 * has to be resolved against the avatars bucket BEFORE `img()`.
 * /api/v2/kols and /api/v2/profiles/search both return the raw column.
 *
 * Skip the resolve and the failure is worse than a blank: measured, `img()` on
 * a bare filename returns its fallback, "/images/podcast_banner.png" — so a
 * PERSON's tile renders PODCAST ARTWORK. Not a missing photo, not initials: a
 * different entity's placeholder on a human face. That is why this returns ""
 * for an unusable photo and lets the tile draw initials itself, rather than
 * passing a fallback image down.
 */
export function speakerAvatar(rawImageUrl?: string | null): string {
  const resolved = getAvatarImageUrl(rawImageUrl);
  return resolved ? img(resolved) : "";
}

/** Show artwork, raw or an old proxied URL (unwrapped by `artThumb`), at its size hint. */
export function showArt(url?: string | null, size = 320): string {
  return url ? artThumb(url, size) : "";
}

/** First word, matching how the snapshot's shortName read. */
function firstWord(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

function fullName(first?: string | null, last?: string | null, fallback = ""): string {
  const joined = [first, last].filter(Boolean).join(" ").trim();
  return joined || fallback;
}

/** Bare, lowercased, no leading "@". Null stays null (X-less). */
function bareHandle(handle?: string | null): string | null {
  if (!handle) return null;
  const bare = handle.trim().replace(/^@/, "").toLowerCase();
  return bare || null;
}

/**
 * Rail tab -> the sort the API understands.
 *
 * "trending" is votes_count_period, which is a REAL window now that
 * /api/v2/kols defaults period_days (see constants/trending.ts). "favorites"
 * has no server ordering: it is the fan's own list, so it is ordered by the
 * favourites list itself.
 */
export const SPEAKER_SORT_BY: Record<Exclude<RailTab, "favorites">, string> = {
  trending: "votes_count_period",
  most: "votes_count",
};

export const SHOW_SORT_BY: Record<Exclude<RailTab, "favorites">, string> = {
  trending: "votes_count_period",
  most: "votes_count",
};

export const RAIL_PAGE_SIZE = 12;

/** Append pages in order, first sighting of a key wins. Server pages can
 *  drift between requests (rankings move), so the same row can arrive twice. */
export function dedupeByKey<T extends { key: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.key) && Boolean(seen.add(row.key)));
}

/**
 * The speaker rail's filter pool. Same client-side-filter reasoning as
 * CATEGORY_POOL_SIZE below, but /api/v2/kols caps `limit` at 50 (schemas/kol.ts),
 * so fifty is the biggest honest pool one request can pull for people.
 */
export const SPEAKER_CATEGORY_POOL_SIZE = 50;

/** Defaults for the speaker rail: real per-speaker counts, server-ranked. */
export function speakerDefaultsUrl(tab: RailTab, page = 1, limit = RAIL_PAGE_SIZE): string {
  const sortBy = tab === "favorites" ? SPEAKER_SORT_BY.trending : SPEAKER_SORT_BY[tab];
  return `/api/v2/kols?sort_by=${sortBy}&limit=${limit}&page=${page}`;
}

/**
 * Speaker search. A leading "@" means the fan is typing a handle, so the query
 * goes to x_handle rather than name — the same branch the production picker
 * takes. skipAutoCreate is LOAD-BEARING: without it this route will
 * Apify-CREATE a profile for a handle-shaped query (j200), so a fan typing in
 * a search box would mint real rows.
 */
export function speakerSearchUrl(query: string, page = 1): string {
  const trimmed = query.trim();
  const param = trimmed.startsWith("@")
    ? `x_handle=${encodeURIComponent(trimmed.replace(/\s/g, ""))}`
    : `name=${encodeURIComponent(trimmed)}`;
  return `/api/v2/profiles/search?${param}&skipAutoCreate=true&limit=${RAIL_PAGE_SIZE}&page=${page}`;
}

/**
 * How many shows to pull when a category pill is active.
 *
 * The category filter has to run CLIENT-SIDE, and this is why: /api/v2/podcasts
 * accepts a `category` param but only feeds it to the Elasticsearch SEARCH
 * branch, so on the plain list branch it is silently ignored. Verified against
 * prod — ?category=technology, politics, health and comedy all return the
 * identical first four podcasts.
 *
 * Filtering twelve rows client-side would be the thing worth refusing: a fan
 * picks Technology and gets an arbitrary subset of page one. Filtering a
 * hundred (the endpoint's cap) and showing the top twelve is a real filter over
 * a real pool. The honest fix is server-side support on the list branch, which
 * is an API change and is logged as tech debt rather than smuggled in here.
 */
export const CATEGORY_POOL_SIZE = 100;

export function showDefaultsUrl(tab: RailTab, page = 1, limit = RAIL_PAGE_SIZE): string {
  const sortBy = tab === "favorites" ? SHOW_SORT_BY.trending : SHOW_SORT_BY[tab];
  return `/api/v2/podcasts?sort_by=${sortBy}&limit=${limit}&page=${page}`;
}

export function showSearchUrl(query: string, page = 1): string {
  return `/api/v2/podcasts?search=${encodeURIComponent(query.trim())}&limit=${RAIL_PAGE_SIZE}&page=${page}`;
}

/**
 * Does this pairing already exist, and at what count?
 *
 * One request at pair-completion, which is exactly when the payoff card needs
 * the answer. Scoped to the chosen show and filtered to the chosen nominee, so
 * the reply is the single nomination in question rather than the show's board.
 */
export function pairStatusUrl(podcastId: string, speaker: LiveSpeaker): string {
  /*
   * The route's x_handle param VALIDATES: it must start with "@" and carry no
   * hyphens, so a bare handle 400s and a slug 400s twice over (found live —
   * every payoff sat on "checking" forever with a 400 underneath). A speaker
   * with a handle gets the precise server-side filter; an X-less speaker has
   * no param this route accepts, so their lookup fetches the show's board and
   * the caller matches the row by slug client-side. limit=100 is the route's
   * cap; a board past 100 rows could miss, which reads as "first" — accepted
   * and noted here because the alternative is a route change.
   */
  const base = `/api/v2/podcasts/${encodeURIComponent(podcastId)}/nominations`;
  if (speaker.handle) {
    return `${base}?x_handle=${encodeURIComponent(`@${speaker.handle}`)}&include_nominee=false&limit=1`;
  }
  return `${base}?include_nominee=false&limit=100`;
}

/**
 * Pick this speaker's row out of the lookup's reply.
 *
 * With a handle the server already filtered, so the first row is the answer.
 * Without one the reply is the whole board and the match is by the nominee's
 * canonical slug — the one identifier an X-less speaker always has.
 */
export function pairRowFor(
  rows: { slug?: string | null; votes_count?: number | null }[],
  speaker: LiveSpeaker
): { votes_count?: number | null }[] {
  if (speaker.handle) return rows;
  if (!speaker.slug) return [];
  const match = rows.find((r) => (r.slug ?? "") === speaker.slug);
  return match ? [match] : [];
}

/** Unwrap the standard {success, data} envelope, or throw with the route's own message. */
export function unwrap<T>(payload: unknown, what: string): T {
  const body = payload as { success?: boolean; data?: T; message?: string; error?: string } | null;
  if (!body || body.success !== true || body.data === undefined || body.data === null) {
    throw new Error(body?.message || body?.error || `Could not load ${what}.`);
  }
  return body.data;
}

/** A row from /api/v2/kols, which is get_user_list's shape. */
export interface KolRow {
  id?: string | null;
  slug?: string | null;
  x_handle?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  image_url?: string | null;
  votes_count?: number | null;
  podcasts_count?: number | null;
  /** Real stored profiles.categories, attached by the route (get_user_list
   *  itself does not return the column). Label-or-slug shaped, same dirt as
   *  the podcast column — see speakerDomains. */
  categories?: unknown;
}

/**
 * A defaults row, which carries real counts.
 *
 * podcasts_count IS the open-nomination count: interfaces/kol.ts states that
 * get_user_list returns it as "distinct podcasts nominated on = active
 * nominations". That is what makes the rail's caption a real number rather
 * than the snapshot's derived one.
 */
export function kolToSpeaker(row: KolRow): LiveSpeaker | null {
  const slug = row.slug?.trim() || null;
  const handle = bareHandle(row.x_handle);
  const key = slug || handle;
  // Without an identifier there is nothing to vote for later, so the row is
  // dropped rather than rendered as an untappable tile.
  if (!key) return null;
  const name = fullName(row.first_name, row.last_name, row.username || handle || "");
  if (!name) return null;
  return {
    key,
    slug,
    // Every row shape this builds from (KOL, profile search, an engage caller's
    // identity) may carry the profile id, and the money path needs it.
    profileId: row.id ?? null,
    handle,
    name,
    shortName: firstWord(name),
    imageUrl: speakerAvatar(row.image_url),
    openCount: typeof row.podcasts_count === "number" ? row.podcasts_count : null,
    totalVotes: typeof row.votes_count === "number" ? row.votes_count : null,
    domains: speakerDomains(row.categories),
  };
}

/** A row from /api/v2/profiles/search: identity only, no counts. */
export interface ProfileRow {
  id?: string | null;
  slug?: string | null;
  x_handle?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  image_url?: string | null;
}

/**
 * A search row. Counts stay null DELIBERATELY: this endpoint selects identity
 * columns only, so we have not been told how many nominations the person has.
 * Zero would be a claim; null is the truth, and renders as no caption.
 */
export function profileToSpeaker(row: ProfileRow): LiveSpeaker | null {
  const speaker = kolToSpeaker(row as KolRow);
  if (!speaker) return null;
  return { ...speaker, openCount: null, totalVotes: null };
}

/** A row from /api/v2/podcasts (list or search). */
export interface PodcastRow {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  nominations_count?: number | null;
  votes_count?: number | null;
  /** Real stored categories, label-or-slug shaped. See showDomains. */
  categories?: unknown;
}

/**
 * A show row from either branch. The search branch is Elasticsearch-backed and
 * returns basic details only, so totals are absent there and the tile carries
 * its name alone — the same rule the snapshot already followed for a show it
 * had no totals for.
 */
export function podcastToShow(row: PodcastRow): LiveShow | null {
  const slug = row.slug?.trim() || null;
  const name = row.name?.trim() || "";
  if (!slug || !name) return null;
  const nominations = typeof row.nominations_count === "number" ? row.nominations_count : null;
  const votes = typeof row.votes_count === "number" ? row.votes_count : null;
  return {
    key: slug,
    slug,
    id: row.id?.trim() || null,
    name,
    imageUrl: showArt(row.image_url),
    totals: nominations === null && votes === null ? null : { nominations, votes },
    domains: showDomains(row.categories),
  };
}

export interface PairStatus {
  /** True only when a real open nomination came back for this exact pair. */
  exists: boolean;
  votes: number;
  /** The real nomination page, when there is one to link to. */
  href: string | null;
}

interface NominationRow {
  votes_count?: number | null;
  x_handle?: string | null;
  nominee_profile_id?: string | null;
}

/**
 * Read the pair's status off the scoped nominations reply.
 *
 * An EMPTY list is the "nobody has asked for this yet" answer, and it is the
 * common one: most pairs a fan can build have never been nominated. A failed
 * request is NOT that answer, which is why this takes an already-unwrapped
 * list — the caller distinguishes "no nomination" from "we could not check",
 * and the payoff card must never present the second as the first.
 */
export function pairStatusFrom(rows: NominationRow[], href: string | null): PairStatus {
  const row = rows[0];
  if (!row) return { exists: false, votes: 0, href: null };
  return {
    exists: true,
    votes: typeof row.votes_count === "number" ? row.votes_count : 0,
    href,
  };
}

/* ── Key catalysts, for the rally step's tag pills ──────────────────── */

/** The catalyst's own profile, as the catalyst list embeds it. */
export interface CatalystProfile {
  id: string;
  slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  bio?: string | null;
  x_follower_count?: number | null;
}

/**
 * One catalyst row (`services/catalysts` `NominationCatalyst`). Only the fields the pills and hover
 * card read; the rest pass through.
 */
export interface CatalystRow {
  id: string;
  name: string;
  image_url?: string | null;
  descriptor?: string | null;
  comment?: string | null;
  profile?: CatalystProfile | null;
}

/** A catalyst the fan can tag, with what the hover card shows. */
export interface TagCatalyst {
  id: string;
  name: string;
  /** Bare X handle, no "@". */
  handle: string;
  /** Ready to render, or "" so the pill draws an initial. */
  imageUrl: string;
  bio: string;
  followers: number | null;
  /** Role label, e.g. "Bitcoin journalist". */
  descriptor: string;
  /** Why they would care about this pairing. */
  reason: string;
  profileSlug: string;
}

/**
 * A nomination as the share step's catalyst actions name it: the show's id and the guest's profile
 * slug. A web pick has no profile yet, and no catalysts can exist for a pairing that is not in the
 * database: the caller answers that locally instead of asking.
 */
export interface CatalystPair {
  podcastId: string;
  nominee: string;
}

/** The pair for a show id and a guest's profile slug, or null when either is missing. */
export function catalystPairFor(podcastId: string | null | undefined, slug: string | null | undefined): CatalystPair | null {
  const nominee = (slug ?? "").trim();
  return podcastId && nominee ? { podcastId, nominee } : null;
}

/** One key per nomination, for "already asked" and "same list" checks. */
export const catalystPairKey = (pair: CatalystPair | null): string | null => (pair ? `${pair.podcastId}:${pair.nominee}` : null);

/** The pair back from its key: effects depend on the key, so a new object for the same nomination asks nothing again. */
export function pairOfKey(key: string): CatalystPair {
  const at = key.indexOf(":");
  return { podcastId: key.slice(0, at), nominee: key.slice(at + 1) };
}

/**
 * Rows -> tag pills. A catalyst is taggable only when it is LINKED to a profile that
 * has an X handle: that handle was checked when the link was made (catalyst research,
 * spec §4.3). An unlinked row's social link is never trusted; research links it first.
 * One per profile; server order (supported first, display_order) kept.
 */
/** X bios carry t.co short links, which say nothing about where they point. */
function withoutShortLinks(bio: string): string {
  return bio.replace(/https?:\/\/t\.co\/\S+/gi, "").replace(/\s+/g, " ").trim();
}

export function taggableCatalysts(rows: CatalystRow[]): TagCatalyst[] {
  const seen = new Set<string>();
  const out: TagCatalyst[] = [];
  for (const row of rows) {
    const p = row.profile;
    const handle = (p?.x_handle ?? "").replace(/^@/, "");
    // A pill tags their X account, so only a profile with one is taggable; one pill per person.
    if (!p || !handle || seen.has(p.id)) continue;
    seen.add(p.id);
    const profileName = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
    out.push({
      id: row.id,
      name: profileName || row.name,
      handle,
      // Same person-photo semantics as the rails: "" for an unusable photo.
      imageUrl: speakerAvatar(p.image_url ?? row.image_url),
      bio: withoutShortLinks(p.bio ?? ""),
      followers: typeof p.x_follower_count === "number" ? p.x_follower_count : null,
      descriptor: (row.descriptor ?? "").trim(),
      reason: (row.comment ?? "").trim(),
      profileSlug: p.slug ?? "",
    });
  }
  return out;
}

/**
 * The toggled catalysts, tagged into the share message.
 *
 * "cc @a @b" sits with the body copy, BEFORE the shared "Powered by" footer
 * when the generator's suffix is present — after it the tags would read as an
 * afterthought to the attribution line rather than part of the fan's message.
 * An edited message that dropped the footer just gets the tags appended.
 */
export function withCatalystTags(message: string, handles: string[]): string {
  if (handles.length === 0) return message;
  const tags = `cc ${handles.map((h) => `@${h.replace(/^@/, "")}`).join(" ")}`;
  const footer = `\n\n${POWERED_BY_FOOTER}`;
  if (message.endsWith(footer)) {
    return `${message.slice(0, -footer.length)}\n\n${tags}${footer}`;
  }
  return `${message}\n\n${tags}`;
}

/* ── The nomination's own curated cards, for the rally step's deck ──── */

/**
 * One row as GET /api/v2/podcasts/{id}/guests/{xHandle}/share-templates
 * returns it — the SAME public route the live nomination page's own hero
 * carousel reads (`hooks/useNominationCustomShareTemplates.ts`). Only the
 * fields the deck needs; the route sends `width`/`height` too.
 */
export interface CustomCardRow {
  slot: number;
  image_url: string;
  hero_order: number | null;
}

/**
 * The nomination's custom-uploaded cards, keyed by a profile slug (canonical,
 * the only option for an X-less nominee) or legacy handle. A web pick has neither, and no custom cards can exist for a
 * pairing that is not in the database.
 */
export function customCardsUrl(podcastId: string, speaker: LiveSpeaker): string | null {
  const identifier = speaker.slug || speaker.handle;
  if (!identifier) return null;
  return `/api/v2/podcasts/${encodeURIComponent(podcastId)}/guests/${encodeURIComponent(identifier)}/share-templates`;
}

/**
 * Rows -> EVERY custom card this nomination has, carousel membership ignored.
 *
 * CAROUSEL MEMBERSHIP IS NOT A PERMISSION, and an earlier cut of this treated it
 * as one: it filtered through `selectCarouselTemplates`, so a slot the admin had
 * uploaded but never ordered into the hero carousel (`hero_order: null`) was
 * withheld from the rally deck as a draft the podcast "chose not to show". That
 * is the wrong read of the field. Every row here is an image an admin uploaded
 * for this nomination FOR SHARING; `carousel_position` only ever answered a
 * narrower question — which of them the guest page's hero rotates through, and
 * which one is the og:image (position 1). Ankit's call, 2026-09-04: the deck
 * offers all of them.
 *
 * THE HERO CAROUSEL STILL FILTERS, DELIBERATELY, so this is a divergence rather
 * than a bug to "fix" back. `components/nomination/HeroSection.tsx` keeps
 * `selectCarouselTemplates` because a hero that auto-rotates on the page really
 * is a curated slot; a deck the fan pages through by hand is not.
 *
 * ORDER: the admin's carousel ordering still leads where they expressed one
 * (position 1 first — the same card the page and the unfurl already show), then
 * whatever else exists by slot. Nothing is dropped and nothing is arbitrary.
 */
export function nominationCustomCards(rows: CustomCardRow[]): NominationCustomCard[] {
  const positioned = rows
    .filter((row) => row.hero_order != null)
    .sort((a, b) => (a.hero_order as number) - (b.hero_order as number));
  const rest = rows
    .filter((row) => row.hero_order == null)
    .sort((a, b) => a.slot - b.slot);
  return [...positioned, ...rest].map((row) => ({ slot: row.slot, imageUrl: row.image_url }));
}

/** Query keys, one factory so a refetch cannot miss a cached list. */
export const nominateKeys = {
  all: ["nominate"] as const,
  // The speaker domain is part of the key for the same reason the show one
  // is: a filtered rail pulls a 50-row pool instead of pages of 12.
  speakers: (tab: RailTab, query: string, domain: string | null = null) =>
    ["nominate", "speakers", tab, query, domain ?? ""] as const,
  // The domain is part of the key because it changes the REQUEST (a filtered
  // rail pulls a 100-row pool instead of 12), not just the rendering.
  shows: (tab: RailTab, query: string, domain: string | null) =>
    ["nominate", "shows", tab, query, domain ?? ""] as const,
  pair: (speakerKey: string, showSlug: string) =>
    ["nominate", "pair", speakerKey, showSlug] as const,
  customCards: (speakerKey: string, showSlug: string) =>
    ["nominate", "customCards", speakerKey, showSlug] as const,
  recommendations: (speakerKey: string, showSlug: string) =>
    ["nominate", "recommendations", speakerKey, showSlug] as const,
};

/**
 * Artwork that arrives RAW from an endpoint (the recommendations rows do).
 *
 * Sized first, then resolved: artThumb rewrites imgix parameters, which only
 * works on the original host, and img() is the last step so only an https or
 * same-origin URL is rendered.
 */
export function artFromRaw(rawUrl?: string | null, size = 320): string {
  return rawUrl ? img(artThumb(rawUrl, size)) : "";
}

/** A recommendation row (`SearchNominationResult`, `services/nominationRecommendationService`). */
export interface NominationSearchRow {
  id: string;
  href: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url?: string | null;
  x_handle?: string | null;
  speaker_slug?: string | null;
  speaker_name: string;
  speaker_image_url?: string | null;
  signatures_count: number;
}

export interface LiveRecommendation {
  speaker: LiveSpeaker;
  show: LiveShow;
  votes: number;
  href: string;
  reason: "same-show" | "same-speaker" | "trending";
}

/**
 * Turn recommendation rows into cards, dropping the pair the fan just built.
 *
 * The REASON is derived from which side actually matched rather than trusted
 * from the request, so a card cannot claim "also wanted on this show" about a
 * different show. Rows are kept in the service's own order: it already ranks
 * pairings first, then speaker-sourced, then podcast-sourced, and re-sorting
 * here would throw that away.
 *
 * Every card is a REAL open nomination with its real count, because this deck
 * asks for a vote and a vote on an invented nomination is a request nobody can
 * act on.
 */
export function recommendationsFromRows(
  rows: NominationSearchRow[],
  speaker: LiveSpeaker,
  show: LiveShow,
  limit = 6
): LiveRecommendation[] {
  const currentHandle = (speaker.handle ?? "").toLowerCase();
  const currentSlug = (speaker.slug ?? "").toLowerCase();
  const out: LiveRecommendation[] = [];

  for (const row of rows) {
    const rowSlug = (row.speaker_slug ?? "").toLowerCase();
    const rowHandle = (row.x_handle ?? "").replace(/^@/, "").toLowerCase();
    const samePerson =
      (rowSlug !== "" && rowSlug === currentSlug) ||
      (rowHandle !== "" && rowHandle === currentHandle);
    const sameShow = row.podcast_slug === show.slug;
    // The pair they just built is not a recommendation.
    if (samePerson && sameShow) continue;

    const key = row.speaker_slug || rowHandle;
    if (!key || !row.podcast_slug) continue;

    out.push({
      speaker: {
        key,
        slug: row.speaker_slug ?? null,
        handle: rowHandle || null,
        name: row.speaker_name,
        shortName: firstWord(row.speaker_name),
        imageUrl: speakerAvatar(row.speaker_image_url),
        // This endpoint reports a per-NOMINATION count, not per-person totals,
        // so the person-level fields stay unknown rather than borrowing it.
        openCount: null,
        totalVotes: null,
      },
      show: {
        key: row.podcast_slug,
        slug: row.podcast_slug,
        id: row.podcast_id,
        name: row.podcast_name,
        imageUrl: artFromRaw(row.podcast_image_url),
        totals: null,
        domains: [],
      },
      votes: row.signatures_count,
      href: row.href,
      reason: sameShow ? "same-show" : samePerson ? "same-speaker" : "trending",
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** An engage caller's UserIdentity as a speaker this stage can pair. */
export function identityToSpeaker(identity: {
  id?: string | null;
  slug?: string | null;
  x_handle?: string | null;
  first_name?: string;
  last_name?: string;
  username?: string;
  image_url?: string;
}): LiveSpeaker | null {
  return kolToSpeaker({
    // Threaded rather than dropped: an engage caller's UserIdentity carries the
    // profile id, and the pledge takeover's beneficiary read is keyed on it.
    id: identity.id ?? null,
    slug: identity.slug ?? null,
    x_handle: identity.x_handle ?? null,
    first_name: identity.first_name ?? null,
    last_name: identity.last_name ?? null,
    username: identity.username ?? null,
    image_url: identity.image_url ?? null,
    // A caller's identity object carries no counts, and inventing zeros here
    // would have the socket claim this person has no open nominations.
    votes_count: null,
    podcasts_count: null,
  });
}

/** An engage caller's Podcast as a show this stage can pair. */
export function podcastObjectToShow(podcast: {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  image_url?: string | null;
  nominations_count?: number | null;
  votes_count?: number | null;
  categories?: unknown;
  /** Only an engage caller's full Podcast carries this; the rails' rows do not. */
  page_config?: { pledge_amounts?: number[] | null } | null;
}): LiveShow | null {
  const show = podcastToShow({ ...podcast, image_url: null });
  if (!show) return null;
  return {
    ...show,
    imageUrl: showArt(podcast.image_url),
    // Threaded rather than dropped: the pledge takeover offers this podcast's own
    // configured amounts, and only a caller holding the whole Podcast has them.
    pledgeAmounts: podcast.page_config?.pledge_amounts ?? null,
  };
}
