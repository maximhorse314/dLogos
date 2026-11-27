/**
 * THE SHARE-IMAGE REGISTRY: every share image of every page, in one place.
 *
 * An entry is one drawable image on one page: its template (the draw function in
 * the candidates register), its words (tone), its role (the page's og:image, an
 * image a `?t=` link can name, or a preview the browser only draws), its scope
 * (one per page, one per fan, one per request param), its `?t=` code, its refresh
 * policy, size and alt text, and which entry points may ask the server to draw it.
 *
 * Everything reads this file: the generator (`services/shareCards`), the og:image
 * resolver (`ogImageFor`), the Server Actions (`app/_shared/share/shareImageActions.ts`),
 * the Admin Hub's tiles and gallery, and every client preview. A type, tone or code
 * that is not here is never drawn, stored or offered. Custom uploads (the 9
 * slots, `c1..c9`) are not share images in this sense and stay outside it.
 *
 * Server-safe: data and pure helpers only. No canvas, no React, no fetch.
 * Docs: docs/features/share-cards/architecture.md.
 */

import type { CandidateKind } from "@/lib/share-templates/shared/types";
import type { ShareToneId } from "./types";

// ─── Vocabulary ──────────────────────────────────────────────────────────────

/** Every template draws at this size. */
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;

export type SharePage = "nomination" | "podcast" | "speaker" | "episode" | "poll";
export const SHARE_PAGES_LIST: readonly SharePage[] = ["nomination", "podcast", "speaker", "episode", "poll"];

export type ShareTheme = "light" | "dark";
export const SHARE_THEMES: readonly ShareTheme[] = ["light", "dark"];

/**
 * - `og`: can be the page's og:image (its default, or the admin's SEO default) and a `?t=` target.
 * - `link`: stored only so a shared `?t=` link unfurls to it.
 * - `preview`: never stored by a page; drawn in the browser (download, gallery) and,
 *   for the Admin Hub composer only, drawn on the server into a one-off object.
 */
export type ShareRole = "og" | "link" | "preview";

/** One per page | one per fan (their profile slug) | one per request param (episode seconds, a catalyst's profile slug). */
export type ShareScope = "page" | "fan" | "param";

/** Who may ask the server to draw an entry. The actions reject any other ask. */
export type ShareTrigger = "ssr" | "vote" | "share" | "rally" | "spin" | "admin";

/**
 * How long a stored image stays current. Every image has ONE deterministic address
 * (`shareImagePath`), so a redraw overwrites it in place:
 * - `"never"`: drawn once, when missing (or on the hub's Regenerate).
 * - `{ maxAgeSeconds }`: also redrawn when the stored object is older than this
 *   (its `Last-Modified`), for an image that states live counts. Redrawn when next
 *   asked for by a trigger (a page render, a vote), never on a timer.
 */
export type ShareRefresh = "never" | { maxAgeSeconds: number };

/**
 * The templates the registry may name: the candidates register's kinds.
 * `drawCandidate`'s table is `satisfies Record<CandidateKind, …>`, so a template
 * without a draw function does not compile.
 */
export type ShareTemplate = CandidateKind;

/**
 * The page identities a request names: SLUGS only (never an X handle, an id or an
 * email). An episode's slug is unique within its podcast, so it carries both.
 */
export interface SharePageIds {
  nomination: { podcast: string; person: string };
  podcast: { podcast: string };
  speaker: { person: string };
  episode: { podcast: string; episode: string };
  poll: { poll: string };
}

/** A page, by identity only. */
export type ShareImageRef<P extends SharePage = SharePage> = { [K in P]: { page: K; ids: SharePageIds[K] } }[P];

/** Names an alt text can state. Each is the entity's display name, or absent. */
export interface ShareAltNames {
  guest?: string;
  podcast?: string;
  episode?: string;
  poll?: string;
}

export interface ShareImageEntry {
  page: SharePage;
  template: ShareTemplate;
  /** The word set inside a family (the nomination default's five tones). */
  tone?: ShareToneId;
  label: string;
  alt: (n: ShareAltNames) => string;
  role: ShareRole;
  scope: ShareScope;
  /**
   * Two lowercase letters, unique per page: the `?t=` value and the file name.
   * Absent only on `preview` entries, which are never addressed.
   */
  code?: string;
  /** Has a dark twin, drawn only when named ("gd" -> "gdd"). */
  dark: boolean;
  refresh: ShareRefresh;
  triggers: readonly ShareTrigger[];
  /** A fan-scope entry draws only for the signed-in fan it is keyed by (it may state their pledge or boost). */
  ownerOnly?: boolean;
}

// ─── The pages ───────────────────────────────────────────────────────────────

export interface SharePageDef<P extends SharePage> {
  /** The og:image when no `?t=` and no admin SEO default names another. */
  defaultImage: ShareImageKey;
  /** Does the page's `generateMetadata` read `?t=`. */
  readsT: boolean;
  /** May an admin pick the page's og:image (`share_overrides.seoDefaultVariant`). */
  seoDefault: boolean;
  /** Custom upload slots (outside the registry): 9 on nomination, 0 elsewhere. */
  customSlots: 0 | 9;
  /** The storage folder of the page's generated images, from its canonical slugs. */
  folder: (ids: SharePageIds[P]) => string;
}

const key = (v: string) => v.trim().toLowerCase();

export const SHARE_PAGES: { [P in SharePage]: SharePageDef<P> } = {
  nomination: {
    defaultImage: "nomination.default",
    readsT: true,
    seoDefault: true,
    customSlots: 9,
    folder: (ids) => `share/nomination/${key(ids.podcast)}/${key(ids.person)}`,
  },
  podcast: {
    defaultImage: "podcast.default",
    readsT: false,
    seoDefault: true,
    customSlots: 0,
    folder: (ids) => `share/podcast/${key(ids.podcast)}`,
  },
  speaker: {
    defaultImage: "speaker.default",
    readsT: false,
    seoDefault: true,
    customSlots: 0,
    folder: (ids) => `share/speaker/${key(ids.person)}`,
  },
  episode: {
    defaultImage: "episode.moment",
    readsT: true,
    seoDefault: false,
    customSlots: 0,
    folder: (ids) => `share/episode/${key(ids.podcast)}/${key(ids.episode)}`,
  },
  poll: {
    defaultImage: "poll.default",
    readsT: false,
    seoDefault: false,
    customSlots: 0,
    folder: (ids) => `share/poll/${key(ids.poll)}`,
  },
};

// ─── The entries ─────────────────────────────────────────────────────────────

/** The nomination cards state the vote count: redrawn when older than ten minutes (when next asked for). */
const LIVE: ShareRefresh = { maxAgeSeconds: 600 };
/** The podcast and speaker cards state their boards' counts: redrawn when older than a day. */
const DAILY: ShareRefresh = { maxAgeSeconds: 86_400 };

const pairAlt = (what: string) => (n: ShareAltNames) =>
  `${what}: ${n.guest ?? "a guest"} on ${n.podcast ?? "a podcast"}, on dLogos`;
const podcastAlt = (what: string) => (n: ShareAltNames) => `${what}: ${n.podcast ?? "a podcast"} on dLogos`;
const speakerAlt = (what: string) => (n: ShareAltNames) => `${what}: ${n.guest ?? "a speaker"} on dLogos`;

/** A nomination tone: the default family with its words, og-eligible. */
const tone = (t: ShareToneId, code: string, label: string, triggers: readonly ShareTrigger[]) =>
  ({
    page: "nomination",
    template: "nomination-default",
    tone: t,
    label,
    alt: pairAlt(t === "default" ? "Vote card" : `Vote card (${label.toLowerCase()})`),
    role: "og",
    scope: "page",
    code,
    dark: true,
    refresh: LIVE,
    triggers,
  }) as const;

/** A nomination card a link can name (Spin's deck, the share sheets). */
const nominationLink = (template: ShareTemplate, code: string, label: string, refresh: ShareRefresh) =>
  ({
    page: "nomination",
    template,
    label,
    alt: pairAlt(label),
    role: "link",
    scope: "page",
    code,
    dark: true,
    refresh,
    triggers: ["spin", "share", "admin"],
  }) as const;

/** One fan's own card, keyed by their profile slug. */
const fan = (template: ShareTemplate, code: string, label: string, dark: boolean, triggers: readonly ShareTrigger[]) =>
  ({
    page: "nomination",
    template,
    label,
    alt: pairAlt(label),
    role: "link",
    scope: "fan",
    code,
    dark,
    refresh: "never",
    triggers,
    ownerOnly: true,
  }) as const;

/** Drawn only in the browser (gallery, carousel, download) and by the hub composer. */
const preview = <P extends SharePage>(page: P, template: ShareTemplate, label: string, alt: (n: ShareAltNames) => string) =>
  ({
    page,
    template,
    label,
    alt,
    role: "preview",
    scope: "page",
    dark: true,
    refresh: "never",
    triggers: ["admin"],
  }) as const;

export const SHARE_IMAGES = {
  // Nomination: the vote card in five tones (og-eligible).
  "nomination.default": tone("default", "gd", "Default", ["ssr", "vote", "share", "rally", "spin", "admin"]),
  "nomination.casual": tone("casual", "gc", "Casual", ["share", "rally", "admin"]),
  "nomination.thoughtful": tone("thoughtful", "gt", "Thoughtful", ["share", "rally", "admin"]),
  "nomination.rally": tone("rally", "gr", "Rally", ["share", "rally", "spin", "admin"]),
  "nomination.hype": tone("hype", "gh", "Hype", ["share", "rally", "spin", "admin"]),

  // Nomination: the cards a link can name (Spin's deck).
  "nomination.invitation": nominationLink("nomination-invitation", "gi", "The ask", "never"),
  "nomination.milestone": nominationLink("nomination-milestone", "gm", "Milestone", LIVE),
  "nomination.rally-poster": nominationLink("nomination-rally-poster", "gp", "Rally poster", LIVE),
  "nomination.to-the-host": nominationLink("nomination-to-the-host", "go", "To the host", LIVE),
  "nomination.first-movers": nominationLink("nomination-first-movers", "gf", "First movers", LIVE),
  "nomination.next-rung": nominationLink("nomination-next-rung", "gn", "Next rung", LIVE),

  // Nomination: one fan's own cards (rally deck, Spin), by the fan's profile slug.
  "nomination.comment": fan("nomination-voices", "fc", "Your comment", true, ["spin", "rally"]),
  "nomination.voter": fan("nomination-voter", "fv", "Your vote", false, ["rally"]),
  "nomination.pledge-cause": fan("nomination-pledge-cause", "fp", "Your pledge and its cause", true, ["rally"]),
  "nomination.pledge-cause-quiet": fan("nomination-pledge-cause", "fq", "Your pledge's cause", true, ["rally"]),
  "nomination.pledge-figure": fan("nomination-pledge-figure", "ff", "Your pledge, the figure", true, ["rally"]),
  "nomination.pledge-pair": fan("nomination-pledge-pair", "fr", "Your pledge, the pair", true, ["rally"]),
  "nomination.boost": fan("nomination-boost", "fb", "Your boost", false, ["rally"]),
  "nomination.boost-quiet": fan("nomination-boost", "fx", "Your boost (no amount)", false, ["rally"]),

  // Nomination: one catalyst's own card, the og:image of their page (`/c/<handle>`), by their
  // profile slug. States the live count, so it refreshes like the vote card.
  "nomination.catalyst-card": {
    page: "nomination",
    template: "nomination-catalyst-card",
    label: "Catalyst card",
    alt: (n: ShareAltNames) => `Catalyst card: ${n.guest ?? "a guest"} on ${n.podcast ?? "a podcast"}, on dLogos`,
    role: "og",
    scope: "param",
    code: "ck",
    dark: false,
    refresh: LIVE,
    triggers: ["ssr"],
  },

  // Nomination: preview only (the Admin Hub gallery and composer).
  "nomination.pitch": preview("nomination", "nomination-generic", "The pitch", pairAlt("The pitch")),
  "nomination.voices": preview("nomination", "nomination-voices", "Voices", pairAlt("Fan voices")),
  "nomination.question": preview("nomination", "nomination-question", "Top question", pairAlt("Top question")),
  "nomination.catalyst": preview("nomination", "nomination-catalyst", "Catalyst", pairAlt("Catalyst")),
  "nomination.confirmed": preview("nomination", "nomination-confirmed", "Confirmed", pairAlt("Episode confirmed")),
  "nomination.episode-live": preview("nomination", "nomination-episode-live", "Episode live", pairAlt("Episode live")),
  "nomination.video": preview("nomination", "nomination-video", "Fan video", pairAlt("Fan video")),
  "nomination.journey": preview("nomination", "nomination-journey", "Journey", pairAlt("Journey")),
  "nomination.voters": preview("nomination", "nomination-voters", "Voters", pairAlt("Voters")),
  "nomination.pledge-pot": preview("nomination", "nomination-pledge-pot", "Pledge pot", pairAlt("Pledge pot")),
  "nomination.pledge-milestone": preview("nomination", "nomination-pledge-milestone", "Pledge milestone", pairAlt("Pledge milestone")),
  "nomination.pledge-backers": preview("nomination", "nomination-pledge-backers", "Pledge backers", pairAlt("Pledge backers")),
  "nomination.pledge-backer": preview("nomination", "nomination-pledge-backer", "Pledge, personal", pairAlt("Pledge")),
  "nomination.pledge-founding": preview("nomination", "nomination-pledge-founding", "Founding pledge", pairAlt("Founding pledge")),

  // Podcast.
  "podcast.default": {
    page: "podcast",
    template: "podcast-default",
    label: "Default",
    alt: podcastAlt("Podcast card"),
    role: "og",
    scope: "page",
    code: "pd",
    dark: true,
    refresh: DAILY,
    triggers: ["ssr", "vote", "share", "admin"],
  },
  "podcast.leaderboard": preview("podcast", "podcast-leaderboard", "Top 3 guests", podcastAlt("Top guests")),
  "podcast.board": preview("podcast", "podcast-board", "Board", podcastAlt("Board")),
  "podcast.wall": preview("podcast", "podcast-wall", "Wall", podcastAlt("Wall")),
  "podcast.duel": preview("podcast", "podcast-duel", "Head to head", podcastAlt("Head to head")),
  "podcast.crowd": preview("podcast", "podcast-crowd", "Crowd", podcastAlt("Crowd")),
  "podcast.podium": preview("podcast", "podcast-podium", "Podium", podcastAlt("Podium")),

  // Speaker.
  "speaker.default": {
    page: "speaker",
    template: "speaker-default",
    label: "Default",
    alt: speakerAlt("Speaker card"),
    role: "og",
    scope: "page",
    code: "sd",
    dark: true,
    refresh: DAILY,
    triggers: ["ssr", "vote", "share", "admin"],
  },
  "speaker.momentum": preview("speaker", "speaker-momentum", "Momentum", speakerAlt("Momentum")),
  "speaker.tally": preview("speaker", "speaker-tally", "Tally", speakerAlt("Tally")),
  "speaker.tally-centred": preview("speaker", "speaker-tally-centred", "Tally, centred", speakerAlt("Tally")),
  "speaker.rooms": preview("speaker", "speaker-rooms", "Rooms", speakerAlt("Rooms")),
  "speaker.duel": preview("speaker", "speaker-duel", "Head to head", speakerAlt("Head to head")),
  "speaker.crowd": preview("speaker", "speaker-crowd", "Crowd", speakerAlt("Crowd")),
  "speaker.plinth": preview("speaker", "speaker-plinth", "Top of the board", speakerAlt("Top of the board")),

  // Episode: one quote card per moment (the request's seconds).
  "episode.moment": {
    page: "episode",
    template: "episode-moment",
    label: "Moment",
    alt: (n: ShareAltNames) => `A moment from ${n.episode ?? "an episode"}${n.podcast ? ` of ${n.podcast}` : ""}, on dLogos`,
    role: "og",
    scope: "param",
    code: "em",
    dark: false,
    refresh: "never",
    triggers: ["share"],
  },

  // Poll: the question, its options and its count (states the count, so it refreshes).
  "poll.default": {
    page: "poll",
    template: "poll-default",
    label: "Default",
    alt: (n: ShareAltNames) => `Poll: ${n.poll ?? "a question"}, on dLogos`,
    role: "og",
    scope: "page",
    code: "qd",
    dark: false,
    refresh: LIVE,
    triggers: ["ssr", "share", "admin"],
  },
} as const satisfies Record<string, ShareImageEntry>;

export type ShareImageKey = keyof typeof SHARE_IMAGES;
export const SHARE_IMAGE_KEYS = Object.keys(SHARE_IMAGES) as ShareImageKey[];

/** The keys of one page's entries. */
export type ShareImageKeyOf<P extends SharePage> = {
  [K in ShareImageKey]: (typeof SHARE_IMAGES)[K]["page"] extends P ? K : never;
}[ShareImageKey];

export function shareImageEntry(image: ShareImageKey): ShareImageEntry {
  return SHARE_IMAGES[image];
}

export function isShareImageKey(v: unknown): v is ShareImageKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(SHARE_IMAGES, v);
}

/** A page's entries, in registry order, optionally narrowed by role, scope or trigger. */
export function shareImagesOf(
  page: SharePage,
  filter: { role?: ShareRole | readonly ShareRole[]; scope?: ShareScope; trigger?: ShareTrigger } = {},
): ShareImageKey[] {
  const roles = filter.role === undefined ? null : ([] as ShareRole[]).concat(filter.role);
  return SHARE_IMAGE_KEYS.filter((k) => {
    const e = shareImageEntry(k);
    return (
      e.page === page &&
      (!roles || roles.includes(e.role)) &&
      (!filter.scope || e.scope === filter.scope) &&
      (!filter.trigger || e.triggers.includes(filter.trigger))
    );
  });
}

/** The page's stored entries (og + link): the ones with an address in storage. */
export function storedShareImagesOf(page: SharePage, scope: ShareScope = "page"): ShareImageKey[] {
  return shareImagesOf(page, { role: ["og", "link"], scope });
}

// ─── Requests, tokens and paths ──────────────────────────────────────────────

/**
 * One image, by identity only: the page, the entry, the theme, and for a fan
 * entry the fan's profile slug, for a param entry the param (episode seconds).
 * What every action and the generator take. Nothing a card states travels in it.
 */
export interface ShareImageRequest<P extends SharePage = SharePage> {
  ref: ShareImageRef<P>;
  image: ShareImageKey;
  /** Light unless named; dark only for an entry with `dark: true`. */
  theme?: ShareTheme;
  /** Fan scope: the fan's profile slug (the signer's `profiles.slug`). */
  fan?: string;
  /** Param scope: the episode moment's whole seconds. */
  param?: string;
}

/**
 * A token's subject: a fan's profile slug or a param (episode seconds), as it
 * appears in a token and a file name. Hyphens and underscores are part of a slug.
 */
export const SHARE_SUBJECT = /^[a-z0-9][a-z0-9_-]{0,99}$/;
const TOKEN = /^([a-z]{2})(d?)(?:-([a-z0-9][a-z0-9_-]{0,99}))?$/;
const CUSTOM_SLOT = /^c([1-9])$/;

/** The subject trimmed and lowercased, or null when it is not a slug (nothing is stripped to make it one). */
export function cleanShareSubject(v: string | number | null | undefined): string | null {
  const s = String(v ?? "").trim().toLowerCase();
  return SHARE_SUBJECT.test(s) ? s : null;
}

/** The request's subject for its scope, or null when the scope needs one and it is missing. */
function subjectOf(entry: ShareImageEntry, req: Pick<ShareImageRequest, "fan" | "param">): string | null | undefined {
  if (entry.scope === "page") return undefined;
  return cleanShareSubject(entry.scope === "fan" ? req.fan : req.param);
}

/**
 * The token that addresses one stored image: `code`, plus "d" for dark, plus
 * "-subject" for a fan or param entry ("gd", "gdd", "fp-maya-chen-3f2a1b", "em-754").
 * It is the `?t=` value (episode pages read their seconds instead) and the file
 * name. Null for a preview entry, or a missing/invalid subject.
 */
export function shareImageToken(req: Pick<ShareImageRequest, "image" | "theme" | "fan" | "param">): string | null {
  const entry = shareImageEntry(req.image);
  if (!entry.code || entry.role === "preview") return null;
  const subject = subjectOf(entry, req);
  if (subject === null) return null;
  const dark = req.theme === "dark" && entry.dark ? "d" : "";
  return `${entry.code}${dark}${subject ? `-${subject}` : ""}`;
}

/** What a `?t=` value names on a page: a registry image, a custom slot, or nothing. */
export type ParsedShareToken =
  | { kind: "image"; image: ShareImageKey; theme: ShareTheme; fan?: string; param?: string; token: string }
  | { kind: "custom"; slot: number };

/**
 * Parse a `?t=` value against one page. Anything the registry does not name is
 * null: the og:image then falls back to the page default, never to a file that
 * was never stored. On an episode page `t` is the moment's seconds.
 */
export function parseShareToken(page: SharePage, raw: string | null | undefined): ParsedShareToken | null {
  const t = String(raw ?? "").trim().toLowerCase();
  if (!t || !SHARE_PAGES[page].readsT) return null;
  if (page === "episode") {
    const seconds = /^\d{1,7}$/.test(t) ? String(Number(t)) : null;
    return seconds === null
      ? null
      : { kind: "image", image: "episode.moment", theme: "light", param: seconds, token: `em-${seconds}` };
  }
  const slot = CUSTOM_SLOT.exec(t);
  if (slot) return SHARE_PAGES[page].customSlots ? { kind: "custom", slot: Number(slot[1]) } : null;
  const m = TOKEN.exec(t);
  if (!m) return null;
  const [, code, dark, subject] = m;
  const image = shareImagesOf(page, { role: ["og", "link"] }).find((k) => shareImageEntry(k).code === code);
  if (!image) return null;
  const entry = shareImageEntry(image);
  if (dark && !entry.dark) return null;
  if ((entry.scope === "page") !== (subject === undefined)) return null;
  const theme: ShareTheme = dark ? "dark" : "light";
  return {
    kind: "image",
    image,
    theme,
    ...(entry.scope === "fan" ? { fan: subject } : null),
    ...(entry.scope === "param" ? { param: subject } : null),
    token: t,
  };
}

/**
 * The `?t=` a shared link carries for this image, or null when it names the
 * page's own default (a bare URL already unfurls to it) or the page reads no `?t=`.
 */
export function shareLinkToken(req: ShareImageRequest): string | null {
  const page = req.ref.page;
  if (!SHARE_PAGES[page].readsT) return null;
  if (page === "episode") return cleanShareSubject(req.param);
  if (req.image === SHARE_PAGES[page].defaultImage && req.theme !== "dark") return null;
  return shareImageToken(req);
}

/**
 * The storage key of one image, DETERMINISTIC: `share/<page>/<slug folder>/<token>.jpg`.
 * The folder is the page's canonical slugs, the token the entry's code (plus "d"
 * and the fan's slug or the param). No content revision, no template version: a
 * redraw (new content, a redesign, the hub's Regenerate) overwrites the same
 * object, so there are never duplicates. Null for a preview entry or a missing subject.
 */
export function shareImagePath(req: ShareImageRequest): string | null {
  const token = shareImageToken(req);
  if (!token) return null;
  const folder = folderOf(req.ref);
  return folder ? `${folder}/${token}.jpg` : null;
}

/**
 * How long the CDN and browsers may keep a stored image: five minutes, the clock
 * of the pages that name it (`cacheLife` entity/content: stale and revalidate
 * 300 s). A redraw at the same address reaches viewers within one page tier, and
 * the shortest refresh (ten minutes) is twice that, so the cache never serves a
 * live card past its window. A client waiting for a redraw probes past the cache
 * (`?probe=`) and checks `Last-Modified` (`waitForShareImage(url, { since })`).
 */
export const SHARE_IMAGE_CACHE_SECONDS = 300;

/**
 * Every stored page image of a page, as requests: its og and link entries in
 * both themes (the dark twin only where the entry has one), by the page's slugs.
 */
export function storedShareImageRequests(ref: ShareImageRef): ShareImageRequest[] {
  return SHARE_THEMES.flatMap((theme) =>
    storedShareImagesOf(ref.page)
      .filter((image) => theme === "light" || shareImageEntry(image).dark)
      .map((image): ShareImageRequest => ({ ref, image, theme })),
  );
}

/**
 * A hub composer card's key: any entry of the page (preview entries included) drawn for a
 * hand-written post, at `share/hub/composer/<page>/<slugs>/<entry>.<theme>.jpg`. Deterministic
 * like every other address (a new draw of the same card overwrites it), outside the page's own
 * folder so it never shadows a stored image.
 */
export function composerImagePath(req: Pick<ShareImageRequest, "ref" | "image" | "theme">): string | null {
  const folder = folderOf(req.ref);
  return folder ? `share/hub/composer/${folder.replace(/^share\//, "")}/${req.image}.${req.theme === "dark" ? "dark" : "light"}.jpg` : null;
}

export function folderOf(ref: ShareImageRef): string | null {
  const ids = ref.ids as unknown as Record<string, string | undefined>;
  if (Object.values(ids).some((v) => !v || !key(v))) return null;
  return (SHARE_PAGES[ref.page].folder as (ids: unknown) => string)(ref.ids);
}

export const SHARE_IMAGES_BUCKET = "seo-images";

/** A bucket path's public URL. */
export function publicShareImageUrl(path: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return base ? `${base}/storage/v1/object/public/${SHARE_IMAGES_BUCKET}/${path}` : null;
}

/** The public URL of a stored image (its one address). */
export function shareImageUrl(req: ShareImageRequest): string | null {
  const path = shareImagePath(req);
  return path ? publicShareImageUrl(path) : null;
}

/** The site-wide fallback og:image. */
export const SITE_SHARE_IMAGE = "/logo_meta.jpg";

// ─── og:image ────────────────────────────────────────────────────────────────

export interface OgImageInput {
  /** The request's `?t=`. */
  t?: string | null;
  /** `share_overrides.seoDefaultVariant`: an og entry's code ("gh", "gdh") or a custom slot ("c3"). */
  seoDefault?: string | null;
  /** Nomination only: the hero carousel's first custom slot, tried before the default. */
  heroSlot?: number | null;
}

/** One step of a page's og:image chain: a registry image or a custom slot. */
export type OgImageStep = { image: Omit<ShareImageRequest, "ref"> } | { customSlot: number };

/**
 * The page's og:image chain, in order: `?t=` (a registry image or a custom slot)
 * → the admin's SEO default (an og entry or a custom slot) → the hero carousel's
 * first slot (nomination) → the page default. The server
 * (`resolveOgImage` in services/shareCards) takes the first step whose image
 * exists, and falls back to the page's own photo, then the site image.
 */
export function ogImageSteps(page: SharePage, input: OgImageInput): OgImageStep[] {
  const steps: OgImageStep[] = [];
  const add = (parsed: ParsedShareToken | null) => {
    if (!parsed) return;
    if (parsed.kind === "custom") steps.push({ customSlot: parsed.slot });
    else steps.push({ image: { image: parsed.image, theme: parsed.theme, fan: parsed.fan, param: parsed.param } });
  };
  add(parseShareToken(page, input.t));
  if (SHARE_PAGES[page].seoDefault) add(parseSeoDefault(page, input.seoDefault));
  if (SHARE_PAGES[page].customSlots && input.heroSlot) steps.push({ customSlot: input.heroSlot });
  const def = SHARE_PAGES[page].defaultImage;
  if (shareImageEntry(def).scope === "page") steps.push({ image: { image: def, theme: "light" } });
  return steps;
}

/** An admin's SEO default: a page-scope og entry (either theme) or, where the page has them, a custom slot. */
export function parseSeoDefault(page: SharePage, raw: string | null | undefined): ParsedShareToken | null {
  const t = String(raw ?? "").trim().toLowerCase();
  const slot = CUSTOM_SLOT.exec(t);
  if (slot) return SHARE_PAGES[page].customSlots ? { kind: "custom", slot: Number(slot[1]) } : null;
  const m = TOKEN.exec(t);
  if (!m || m[3] !== undefined) return null;
  const image = shareImagesOf(page, { role: "og", scope: "page" }).find((k) => shareImageEntry(k).code === m[1]);
  if (!image || (m[2] && !shareImageEntry(image).dark)) return null;
  return { kind: "image", image, theme: m[2] ? "dark" : "light", token: t };
}

/** The codes an admin may pick as a page's SEO default: its og entries, light then dark. */
export function seoDefaultChoices(page: SharePage): Array<{ image: ShareImageKey; theme: ShareTheme; token: string }> {
  return SHARE_THEMES.flatMap((theme) =>
    shareImagesOf(page, { role: "og", scope: "page" })
      .filter((image) => theme === "light" || shareImageEntry(image).dark)
      .map((image) => ({ image, theme, token: shareImageToken({ image, theme })! })),
  );
}
