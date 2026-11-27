/** One related-nomination card — the shape `components/nomination/RelatedNominations` and the
 *  nomination page's related section both render. */
export interface NominationCardData {
  id: string;
  speakerName: string;
  speakerImage: string;
  podcastName: string;
  podcastImage: string;
  podcastId: string;
  speakerHandle: string;
  description: string;
  votes: number;
  href: string;
}
