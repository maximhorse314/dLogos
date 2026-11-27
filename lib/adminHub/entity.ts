/** The page an Admin Hub opens on (its kind and refs), built by the App pages (pageEntity.ts) and read by the hub (components/admin/hub). */
export type HubEntityKind = "podcast" | "speaker" | "nomination";

export interface HubPodcastRef { id: string; slug: string; name: string; imageUrl: string | null }
export interface HubSpeakerRef { id: string; slug: string; name: string; xHandle: string | null; imageUrl: string | null }

export interface HubEntity {
  kind: HubEntityKind;
  /** podcast: podcasts.id · speaker: profiles.id · nomination: `${podcastId}:${profileId}` */
  key: string;
  /** "Michael Saylor on The Joe Rogan Experience" for a nomination. */
  name: string;
  /** Absolute public page URL. */
  href: string;
  podcast?: HubPodcastRef;
  speaker?: HubSpeakerRef;
}
