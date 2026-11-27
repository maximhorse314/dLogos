export type BrandId = "dlogos" | "podcastshaper";

export interface BrandConfig {
  id: BrandId;
  name: string;
  tagline: string;
  origin: string;
  logo: { light: string; dark: string };
  twitter: string;
  ogImage: string;
  forceDarkMode: boolean;
}

export function getBrandFromHostname(hostname: string): BrandId {
  if (hostname.includes("podcastshaper.com") || hostname.includes("podcastshaper.local")) {
    return "podcastshaper";
  }
  return "dlogos";
}

export const BRAND_CONFIG: Record<BrandId, BrandConfig> = {
  dlogos: {
    id: "dlogos",
    name: "dLogos",
    tagline: "Shape podcast episodes",
    origin: "https://dlogos.xyz",
    logo: {
      light: "/dLogos_full_text_black.svg",
      dark: "/dLogos_full_text_white.svg",
    },
    twitter: "@dlogosxyz",
    ogImage: "https://dlogos.xyz/logo_meta.jpg",
    forceDarkMode: false,
  },
  podcastshaper: {
    id: "podcastshaper",
    name: "Podcast Shaper",
    tagline: "Shape the conversations you want to hear",
    origin: "https://dlogos.xyz",
    logo: {
      light: "/podcastshaper_logo_black.svg",
      dark: "/podcastshaper_logo_white.svg",
    },
    twitter: "@dlogosxyz",
    ogImage: "https://podcastshaper.com/podcastshaper_og.png",
    forceDarkMode: true,
  },
};
