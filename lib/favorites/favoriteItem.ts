import type { PodcastNomination } from "@/interfaces/podcast";

/** One row of a favourites list (podcasts or speakers): the profile's favourites tab and the legacy list. */
export interface FavoriteItem {
  id: string;
  name: string;
  logo: string;
  creator: string;
  verified: boolean;
  active: boolean;
  dateAdded: Date;
  type: "podcasts" | "speakers";
  href: string;
  nomineesCount?: number;
  votesCount?: number;
  topNominees?: PodcastNomination[];
}
