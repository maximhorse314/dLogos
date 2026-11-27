/**
 * The site footer's pure pieces: types, links, and the helpers both the server
 * markup and the constellation island use. Imports only the orbit geometry,
 * so the island's chunk carries nothing it does not need.
 */

import { RIDERS } from "./orbit";

/** One "X on Y" nomination for the strip. Image URLs are raw (resolved at render). */
export interface FooterNominationItem {
  href: string;
  handle: string;
  showSlug: string;
  votes: number;
  name: string;
  showName: string;
  imageUrl: string;
  showImageUrl: string;
}

/** One mark in the constellation: a speaker's face or a show's artwork, already optimized. */
export interface SkyItem {
  key: string;
  name: string;
  /** The speaker's or the show's own page. */
  href: string;
  src: string;
  srcSet?: string;
}

export interface SkyPool {
  faces: SkyItem[];
  shows: SkyItem[];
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
      { label: "Nominations", href: "/nominations" },
      { label: "Podcasts", href: "/podcasts" },
      { label: "Speakers", href: "/speakers" },
      { label: "Polls", href: "/polls" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about-us" },
      // The landing is the fans' page. Signed in, SiteLink sends `/` to the dashboard (`/home`), as with Home.
      { label: "For fans", href: "/" },
      { label: "For hosts", href: "/for-hosts" },
      { label: "For guests", href: "/for-guests" },
      // /sponsors and /for-beneficiaries stay live but are internal: shared by link, not listed here.
      { label: "Blog", href: "/blog" },
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "mailto:team@dlogos.xyz", external: true },
    ],
  },
];

/** Legal lives in the bottom bar only. */
export const LEGAL_LINKS: FooterLink[] = [
  { label: "Terms", href: "/terms" },
  { label: "Privacy", href: "/privacy" },
];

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

/** How many marks of each kind the orbits hold. */
export const SKY_SEATS = {
  faces: RIDERS.filter((r) => r.kind === "face").length,
  shows: RIDERS.filter((r) => r.kind === "show").length,
} as const;

/**
 * Keeps names the strip already carries out of the sky, but never thins a kind
 * below what the orbits hold.
 */
export function withoutNames(pool: SkyPool, names: string[]): SkyPool {
  if (!names.length) return pool;
  const out = new Set(names.map((n) => n.trim().toLowerCase()));
  const keep = (items: SkyItem[]) => items.filter((i) => !out.has(i.name.trim().toLowerCase()));
  const faces = keep(pool.faces);
  const shows = keep(pool.shows);
  return {
    faces: faces.length >= SKY_SEATS.faces ? faces : pool.faces,
    shows: shows.length >= SKY_SEATS.shows ? shows : pool.shows,
  };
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
