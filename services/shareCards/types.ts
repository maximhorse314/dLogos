import type { ShareImageRef, ShareImageRequest } from "@/lib/share-templates/registry";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";

/** A person as the cards need them. */
export interface PersonRow {
  id: string;
  slug: string;
  xHandle: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  imageUrl: string | null;
}

export interface PodcastRow {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
}

/** One fan, read by their profile slug: what their own cards may state. */
export interface FanRow {
  /** The fan's profile slug: what their cards are keyed and owner-matched by. */
  slug: string;
  /** The signature's email: only to find the fan's pledge and boosts, never an address. */
  email: string;
  /** As publicly listed ("Jane D."), or null for a private signer. */
  publicName: string | null;
  imageUrl: string | null;
  comment: string | null;
  signatureNumber: number | null;
  /** The fan's latest confirmed pledge on the pair. */
  pledge: { amountCents: number; organizationName: string | null; organizationLogoUrl: string | null } | null;
  /** The fan's paid boosts on the pair, summed (cents), or null. */
  boostCents: number | null;
}

/**
 * A page resolved to its rows and canonical identity (slugs), plus every STATIC
 * fact its images state (names, photos, the admin's overrides and heading, the
 * printed link, the site-wide CTA config).
 */
export interface ResolvedPage {
  /** The page by its canonical slugs: the folder its images live in. */
  ref: ShareImageRef;
  podcast: PodcastRow | null;
  person: PersonRow | null;
  /** The page's own validated `share_overrides`, or null. */
  overrides: ShareOverrides | null;
  /** The printed link (`dlogos.xyz/d/<alias>`), or null. */
  siteLabel: string | null;
  /** The nomination's heading override. */
  customTitle: string | null;
  /** The site-wide CTA config (the template layer under every card's CTA); null for none. */
  ctaConfig: ShareCardCtaConfig | null;
  episode: { id: string; title: string; imageUrl: string | null } | null;
  poll: { slug: string; question: string; subject: string | null; room: string | null; options: string[] } | null;
}

/** One requested image, resolved: the canonical request, its one address and what a link carries. */
export interface ResolvedShareImage {
  request: ShareImageRequest;
  path: string;
  url: string;
  /** The `?t=` a link carries once the image exists; null for the page default. */
  token: string | null;
}

/** One draw the route is asked for. */
export interface DrawJob {
  request: ShareImageRequest;
  /** Draw even when the object exists (the hub's Regenerate). */
  force?: boolean;
  /** A hub composer card: drawn at its composer address (`composerImagePath`) instead of the page's folder. */
  compose?: boolean;
}
