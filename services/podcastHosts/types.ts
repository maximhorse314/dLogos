export type { HostedPodcast } from "@/services/podcasts/types";

/** A speaker profile a host card links to (public fields only). */
export interface HostProfile {
  id: string;
  slug: string;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  image_url: string | null;
}
