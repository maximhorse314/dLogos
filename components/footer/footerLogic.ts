import { generatePodGuestUrl, getAvatarImageUrl } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import { profileUrl } from "@/lib/seo/profileUrl";

/** One nomination the footer can show: render-ready, images already proxied. */
export interface FooterNomination {
  key: string;
  name: string;
  showName: string;
  href: string;
  faceUrl: string | null;
  artUrl: string | null;
  votes: number;
}

/** A row of GET /api/v2/explore/featured-nominations (only the fields read here). */
export interface FeaturedNominationRow {
  x_handle: string;
  votes_count: number;
  nominee?: {
    slug?: string | null;
    first_name: string | null;
    last_name: string | null;
    image_url: string | null;
  } | null;
  podcast?: { name: string; slug: string; image_url: string | null } | null;
}

function displayName(row: FeaturedNominationRow): string {
  const full = [row.nominee?.first_name, row.nominee?.last_name].filter(Boolean).join(" ").trim();
  return full || `@${row.x_handle.replace(/^@/, "")}`;
}

/**
 * Maps the admin-pinned nominations to footer cards. A row without a show (or
 * whose link cannot be built) is dropped: the card is a link, and a card that
 * goes nowhere is worse than one fewer card.
 */
export function toFooterNominations(rows: FeaturedNominationRow[]): FooterNomination[] {
  const out: FooterNomination[] = [];
  for (const row of rows) {
    if (!row.podcast?.slug) continue;
    const handle = row.x_handle.replace(/^@/, "");
    // Slug first: canonical, and the handle URL only reaches the page by a 308.
    const href = generatePodGuestUrl(row.podcast.slug, row.nominee?.slug || `@${handle}`);
    if (!href) continue;
    // profiles.image_url is often a bare storage filename (g66), so resolve it
    // before the proxy, or the proxy is handed something that is not a URL.
    const face = getAvatarImageUrl(row.nominee?.image_url);
    out.push({
      key: `${row.podcast.slug}:${handle}`,
      name: displayName(row),
      showName: row.podcast.name,
      href,
      faceUrl: face ? imageUrlOr(face) : null,
      artUrl: row.podcast.image_url ? imageUrlOr(row.podcast.image_url) : null,
      votes: row.votes_count,
    });
  }
  return out;
}

export function initialsOf(name: string): string {
  const parts = name.replace(/^@/, "").split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => Array.from(p)[0] ?? "")
    .join("")
    .toUpperCase();
}

export function formatVotes(n: number): string {
  return n.toLocaleString("en-US");
}

export interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
}

export const FOOTER_COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "Home", href: "/" },
      { label: "Nominations", href: "/explore" },
      { label: "Podcasts", href: "/podcasts" },
      { label: "Speakers", href: "/speakers" },
      { label: "Polls", href: "/polls" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about-us" },
      { label: "For podcasters", href: "/podcasters" },
      { label: "For guests", href: "/for-guests" },
      { label: "For sponsors", href: "/sponsors" },
      { label: "For beneficiaries", href: "/for-beneficiaries" },
      { label: "Blog", href: "/blog" },
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "mailto:team@dlogos.xyz", external: true },
    ],
  },
];

/** Legal lives in the bottom bar only. It used to appear twice. */
export const LEGAL_LINKS: FooterLink[] = [
  { label: "Terms", href: "/terms" },
  { label: "Privacy", href: "/privacy" },
];

/* ── Collage ─────────────────────────────────────────────────────────── */

export interface CollageItem {
  key: string;
  name: string;
  src: string;
  /** The speaker's or the show's own page. */
  href: string;
}

export interface CollagePool {
  faces: CollageItem[];
  shows: CollageItem[];
}

/** Rows of GET /api/v2/kols and GET /api/v2/podcasts (only the fields read here). */
export interface CollageSpeakerRow {
  id: string;
  slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
}

export interface CollageShowRow {
  id: string;
  slug?: string | null;
  name: string;
  image_url?: string | null;
}

/**
 * Trending speakers and shows for the footer collage. A row with no picture is
 * dropped rather than drawn as initials: the collage is only faces and artwork,
 * and a row with no page to link to is dropped too, since every mark is a link.
 * `thumb` shrinks large artwork (imgix ships 3000px originals, j337).
 */
export function toCollagePool(
  speakers: CollageSpeakerRow[],
  shows: CollageShowRow[],
  thumb: (url: string) => string,
): CollagePool {
  const faces: CollageItem[] = [];
  for (const sp of speakers) {
    const face = getAvatarImageUrl(sp.image_url);
    const id = sp.slug || sp.x_handle;
    if (!face || !id) continue;
    const name = [sp.first_name, sp.last_name].filter(Boolean).join(" ").trim() || (sp.x_handle ?? "");
    faces.push({ key: `p:${sp.id}`, name, src: imageUrlOr(face), href: profileUrl(id) });
  }
  const plates: CollageItem[] = [];
  for (const sh of shows) {
    if (!sh.image_url || !sh.slug) continue;
    plates.push({ key: `s:${sh.id}`, name: sh.name, src: thumb(sh.image_url), href: `/podcasts/${sh.slug}` });
  }
  return { faces, shows: plates };
}

/** Fisher-Yates with an injectable random source, so tests can pin the order. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
