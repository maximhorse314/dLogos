import type { ProfilePageConfig } from "@/interfaces/petition";

/**
 * The profile page's gate: the one `profiles` row by slug that answers the 404, the `<head>`,
 * the speaker-or-fan decision and the hero. `node_type` is resolved (the follower-count fallback
 * applied), and the owner ids are reduced to `isRegistered`.
 */
export interface ProfileGate {
  id: string;
  username: string | null;
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  custom_title: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  website: string | null;
  node_type: "fan" | "kol" | "org";
  page_config: ProfilePageConfig | null;
  social_links: Array<{ name: string; url: string }> | null;
  categories: string[] | null;
  tags: string[] | null;
  /** A claimed profile (a Supabase or Dynamic user): the fan feed is read only then. */
  isRegistered: boolean;
}

export interface ProfileSlugQuery {
  /** Normalized by the caller: decoded, trimmed, lowercase. */
  slug: string;
}

/** The columns one URL segment can name a profile by (`profileAddressOf`). */
export interface ProfileAddress {
  slug: string;
  username: string;
  /** Canonical `@lowercase`. */
  xHandle: string;
}

/** A fan's public vote totals (`getFanVoteCounts`). */
export interface FanVoteCounts {
  votes: number;
  /** Distinct nominees voted for. */
  nominees: number;
}

/** A person as the subject resolvers return it (`resolvePerson`): a user or a reserved public figure. */
export interface PersonRow {
  id: string;
  slug: string;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  profile_type: "user" | "reserved";
  node_type: "fan" | "kol" | "org";
  x_follower_count: number | null;
}
