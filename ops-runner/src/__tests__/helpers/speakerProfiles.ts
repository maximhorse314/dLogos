// ops-runner/src/__tests__/helpers/speakerProfiles.ts
// Profile fixtures for speaker-resolution tests (not a test file).
import type { ResolverProfile } from "../../podcastIndex/speakers/profiles";

export const prof = (id: string, first: string | null, last: string | null, over: Partial<ResolverProfile> = {}): ResolverProfile => ({
  id,
  slug: id,
  first_name: first,
  last_name: last,
  x_handle: null,
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
  categories: null,
  ...over,
});
