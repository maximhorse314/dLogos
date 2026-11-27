import type { SEOHeadProps } from "@/lib/seo/headProps";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_BASE_URL ||
  "https://dlogos.xyz";

/**
 * Canonical "last reviewed / last updated" date for the evergreen foundation
 * pages (home, about, faq, learn hubs, …). Single source of truth: it drives
 * both the static sitemap `lastmod` and the on-page date signals
 * (visible "Last updated" text + JSON-LD `dateModified`) so every crawler and
 * AI-citation system sees a consistent freshness signal. Bump this whenever
 * the content of those pages is materially updated.
 */
export const SEO_FOUNDATION_LASTMOD = "2026-05-15T00:00:00.000Z";

export const PAGE_SEO: Record<string, SEOHeadProps> = {
  home: {
    title: "dLogos | Make important conversations happen",
    description:
      "Vote for guests and help shape the conversations your favorite podcasts record next.",
    canonical: `${SITE_URL}/`,
    url: `${SITE_URL}/`,
    keywords:
      "audience-driven podcasting, podcast guest voting, vote for podcast guests, podcast nominations, listener demand platform, dLogos",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  explore: {
    title: "Explore the conversations fans want next | dLogos",
    description:
      "Discover the newest nominations, fastest-rising guests, and topics fans want podcasts to cover next.",
    canonical: `${SITE_URL}/explore`,
    url: `${SITE_URL}/explore`,
    keywords: "explore podcast nominations, newest podcast guest demand, dLogos explore",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  podcasts: {
    title: "Podcast Guest Demand and Listener Signals | dLogos Podcasts",
    description:
      "Browse podcasts where fans nominate guests, vote on demand, and shape the next episode before it is recorded.",
    canonical: `${SITE_URL}/podcasts`,
    url: `${SITE_URL}/podcasts`,
    keywords:
      "podcast guest demand, podcast nominations, audience-driven podcasting, listener signals, podcast guest voting",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  nominations: {
    title: "Podcast Guest Nominations Fans Are Voting On | dLogos",
    description:
      "Browse the guests fans have nominated for podcasts, ranked by votes. Filter by category, sort by trending, most voted or newest, and add your vote.",
    canonical: `${SITE_URL}/nominations`,
    url: `${SITE_URL}/nominations`,
    keywords:
      "podcast nominations, podcast guest nominations, vote for podcast guests, trending podcast guests, audience-driven podcasting",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  speakers: {
    title: "Speakers Fans Want on Podcasts | dLogos",
    description:
      "Discover speakers and public figures with real listener demand across podcasts, then vote to help book the conversations you want to hear.",
    canonical: `${SITE_URL}/speakers`,
    url: `${SITE_URL}/speakers`,
    keywords:
      "podcast speakers, vote for podcast guests, speaker nominations, podcast demand signals, audience-driven podcasting",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  faq: {
    title: "Podcast Guest Voting FAQ: How dLogos Works | dLogos",
    description:
      "Learn how dLogos works, how podcast guest voting works, and how audience-driven podcasting helps fans and podcasters coordinate demand.",
    canonical: `${SITE_URL}/faq`,
    url: `${SITE_URL}/faq`,
    keywords:
      "dLogos FAQ, podcast guest voting FAQ, audience-driven podcasting FAQ, podcast nominations help",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  podcasters: {
    title: "For Hosts | dLogos",
    description:
      "See how dLogos helps podcasters capture guest demand, listener intent, and community momentum before recording the next episode.",
    canonical: `${SITE_URL}/for-hosts`,
    url: `${SITE_URL}/for-hosts`,
    keywords:
      "for hosts, for podcasters, podcast audience insights, podcast guest demand, listener feedback, audience-driven podcasting",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  forBeneficiaries: {
    title: "For Beneficiaries | dLogos",
    description:
      "Attach your cause to the podcast conversations people are already asking for. Stand beside a nomination, rally your people behind it, and see how fan pledges reach your organization.",
    canonical: `${SITE_URL}/for-beneficiaries`,
    url: `${SITE_URL}/for-beneficiaries`,
    keywords:
      "nonprofit podcast, cause marketing, charity awareness, podcast nominations, fan pledges, beneficiary",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  forGuests: {
    title: "For Guests | dLogos",
    description:
      "See where your audience wants you. Fans nominate you for shows, and every vote lands on your public speaker page, ranked by show, with the questions they want asked.",
    canonical: `${SITE_URL}/for-guests`,
    url: `${SITE_URL}/for-guests`,
    keywords:
      "podcast guest, get booked on podcasts, podcast guest pitch, speaker page, podcast nominations, fan demand",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  sponsors: {
    title: "For Sponsors | dLogos",
    description:
      "Put your brand on the podcast conversations fans are asking for. Sponsor a live nomination: your name beside the guest, the show and the fans who asked, with a weekly report on impressions and CPM.",
    canonical: `${SITE_URL}/sponsors`,
    url: `${SITE_URL}/sponsors`,
    keywords:
      "podcast sponsorship, sponsor a podcast episode, podcast advertising alternative, brand sponsorship, audience-driven podcasting, dLogos sponsors",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  links: {
    title: "dLogos | Make important conversations happen",
    description: "The investor deck, pages for hosts, guests, fans, sponsors and causes, the vision, and time with Ankit. Every dLogos link in one place.",
    canonical: `${SITE_URL}/links`,
    url: `${SITE_URL}/links`,
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  about: {
    title: "About dLogos | Audience-Driven Podcasting",
    description:
      "Meet the founders behind dLogos and learn why we are building the audience-driven podcasting layer for speakers, hosts, and fans.",
    canonical: `${SITE_URL}/about`,
    url: `${SITE_URL}/about`,
    keywords:
      "about dLogos, dLogos founders, audience-driven podcasting company, podcast demand platform",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  learnAudienceDrivenPodcasting: {
    title: "What Is Audience-Driven Podcasting? | dLogos Learn",
    description:
      "A practical guide to audience-driven podcasting, why listener demand matters before recording, and how dLogos turns that signal into action.",
    canonical: `${SITE_URL}/learn/audience-driven-podcasting`,
    url: `${SITE_URL}/learn/audience-driven-podcasting`,
    keywords:
      "audience-driven podcasting, podcast audience demand, listener-led podcasts, podcast demand generation",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  learnNominateGuests: {
    title: "How to Nominate Podcast Guests Effectively | dLogos Learn",
    description:
      "Learn how to nominate podcast guests, build support around a guest pitch, and improve the odds that a host books the conversation.",
    canonical: `${SITE_URL}/learn/how-to-nominate-podcast-guests`,
    url: `${SITE_URL}/learn/how-to-nominate-podcast-guests`,
    keywords:
      "how to nominate podcast guests, podcast guest nominations, vote for podcast guests, podcast guest demand",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  aboutUs: {
    title: "About dLogos | Dialogue, Decided by Everyone",
    description:
      "Fans name the guests and shows they want to hear, in public, with a name on every vote. Why dLogos exists, how it works, and the founders building it.",
    keywords:
      "about dLogos, dLogos founders, Ankit Bhatia, Brian Lowenstein, dialogue activism, audience-driven podcasting, podcast guest nominations",
    // Without these the SEOHead fallback canonicalizes the page to the homepage
    canonical: `${SITE_URL}/about-us`,
    url: `${SITE_URL}/about-us`,
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  forFans: {
    title: "For Fans: Shape the Podcasts You Love | dLogos",
    description:
      "Nominate guests, vote on who you want to hear, and help decide what your favorite podcasts record next.",
    canonical: `${SITE_URL}/for-fans`,
    url: `${SITE_URL}/for-fans`,
    keywords:
      "podcast fans, vote for podcast guests, nominate podcast guests, shape podcast episodes, dLogos",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  nominate: {
    title: "Nominate a Podcast Guest | dLogos",
    description:
      "Pick a podcast, nominate the guest you want to hear, and rally other fans to make the conversation happen.",
    // Canonical on dlogos.xyz on purpose: podcastshaper.com rewrites its root
    // to this page, so this consolidates the duplicate domain for search.
    canonical: `${SITE_URL}/podcasts/nominate`,
    url: `${SITE_URL}/podcasts/nominate`,
    keywords:
      "nominate podcast guest, suggest podcast guest, podcast guest voting, dLogos",
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  privacy: {
    title: "Privacy Policy | dLogos",
    description:
      "How dLogos collects, uses, and protects your personal information across the platform.",
    canonical: `${SITE_URL}/privacy`,
    url: `${SITE_URL}/privacy`,
    image: `${SITE_URL}/logo_meta.jpg`,
  },
  terms: {
    title: "Terms of Service | dLogos",
    description:
      "The terms that govern your use of dLogos, including accounts, content, petitions, and payments.",
    canonical: `${SITE_URL}/terms`,
    url: `${SITE_URL}/terms`,
    image: `${SITE_URL}/logo_meta.jpg`,
  },
};

export function assertProdSiteUrl(): void {
  if (typeof window !== "undefined") return; // server-only
  if (process.env.NODE_ENV !== "production") return;
  if (!SITE_URL || SITE_URL.includes("localhost")) {
    console.error(
      `[seo] NEXT_PUBLIC_SITE_URL is not set in production. Canonical URLs will leak: ${SITE_URL}`,
    );
  }
}
