// Authored demo fixtures. Discipline: per-table modules in this directory,
// stable uuid-shaped ids from ids.ts (API routes zod-validate .uuid()),
// cross-references via the IDS map, deterministic content, no faker.
// Empty arrays are deliberate seeds: the table is known and simply has no
// rows, so it never warns.
import type { FixtureSet } from "../store";
import { podcasts, podcastHosts } from "./podcasts";
import { profiles } from "./profiles";
import { nominationSignatures } from "./nominationSignatures";
import { pledgeShowcaseBeneficiaries, pledgeShowcaseCatalysts, pledgeShowcaseOrganizations, pledgeShowcasePledges } from "./pledgeShowcase";
import {
  catalystShowcaseCatalysts,
  catalystShowcaseProfiles,
  catalystShowcaseSignatures,
  catalystShowcaseTopics,
} from "./catalystShowcase";
import { topics, topicVotes, topicComments } from "./topics";
import {
  podcastNominationMetadata,
  podcastEmbeddedMedia,
  nominationPageViews,
  nominationShares,
  nominationBoosts,
  nominationFavorites,
} from "./nominationContent";
import { campaigns, campaignSignatures } from "./campaigns";
import {
  episodes,
  episodeTakeaways,
  episodeChapters,
  episodeClaims,
  episodeTranscriptSegments,
} from "./episodes";
import { episodeSpeakers } from "./episodeSpeakers";
import { blogPosts, blogCategories, blogTags, blogPostTags } from "./blog";
import { urlAliases, shareLinkAliases } from "./shortLinks";
import { polls, pollOptions, pollVotes } from "./polls";
import { eventPodcasts, podcastManagers } from "./events";

export const FIXTURES: FixtureSet = {
  podcasts: [...podcasts, ...eventPodcasts],
  podcast_hosts: podcastHosts,
  profiles: [...profiles, ...catalystShowcaseProfiles],
  campaigns,
  campaign_signatures: campaignSignatures,
  campaign_videos: [],
  campaign_catalysts: [],
  nomination_signatures: [...nominationSignatures, ...catalystShowcaseSignatures],
  // The pledge showcase's Key Catalysts, plus one invited catalyst and one championing (catalystShowcase.ts).
  nomination_catalysts: [...pledgeShowcaseCatalysts, ...catalystShowcaseCatalysts],
  topics: [...topics, ...catalystShowcaseTopics],
  topic_votes: topicVotes,
  topic_comments: topicComments,
  podcast_nomination_metadata: podcastNominationMetadata,
  podcast_embedded_media: podcastEmbeddedMedia,
  nomination_page_views: nominationPageViews,
  nomination_shares: nominationShares,
  nomination_boosts: nominationBoosts,
  nomination_favorites: nominationFavorites,
  // Known-and-empty on the demo journey:
  nomination_custom_share_templates: [],
  custom_share_templates: [],
  nomination_videos: [],
  nomination_updates: [],
  podcast_favorites: [],
  speaker_favorites: [],
  // episodes: fully-processed demo episode + its breakdown (phase 12)
  episodes,
  episode_takeaways: episodeTakeaways,
  episode_chapters: episodeChapters,
  episode_claims: episodeClaims,
  episode_transcript_segments: episodeTranscriptSegments,
  // Who spoke on it (the podcast index): Carmack's appearance on JRE (P5's badge and Recent Appearances).
  episode_speakers: episodeSpeakers,
  episode_saves: [],
  episode_ratings: [],
  episode_comments: [],
  // The pledge showcase (fixtures/pledgeShowcase.ts): its causes, their assignments and its pledges.
  podcast_pledges: pledgeShowcasePledges,
  verified_organizations: pledgeShowcaseOrganizations,
  nomination_beneficiaries: pledgeShowcaseBeneficiaries,
  explore_featured_nominations: [],
  nomination_sponsors: [],
  campaign_speakers: [], // profile "campaigns" section (crawl-surfaced)
  notifications: [], // notifications bell on logged-in surfaces (login-surfaced)
  // blog (phase 13)
  blog_posts: blogPosts,
  blog_categories: blogCategories,
  blog_tags: blogTags,
  blog_post_tags: blogPostTags,
  // Short links (/d/<alias>): two nominations carry one (shortLinks.ts), with
  // the view's answer seeded beside them since the demo has no view. The regen
  // queue stays empty: the demo never re-renders stored cards.
  url_aliases: urlAliases,
  share_link_aliases: shareLinkAliases,
  share_card_regen_queue: [],
  // Polls (/polls, /polls/<slug>): a show with four public polls, a speaker's and a nomination's,
  // one hidden and one draft; counts derived from the votes (polls.ts).
  polls,
  poll_options: pollOptions,
  poll_votes: pollVotes,
  // Podcast managers (Admin Hub access; the podcast and nomination navs read it for every
  // signed-in non-admin viewer): one, the event show's (fixtures/events.ts). Its event form's
  // responses start empty.
  podcast_managers: podcastManagers,
  podcast_form_responses: [],
  // Seeding guardrails config read (services/appConfig): no row = prod defaults.
  // The Spin pool row starts present and empty: the demo store has no unique key, so
  // parallel lanes creating it would each insert one; with the row there they take the
  // compare-and-swap update path (services/spin/store.ts appendSpinPool).
  app_configs: [
    { key: "spin_generated_pool", value: JSON.stringify({ version: 1, updatedAt: null, speakers: [], cards: [] }), updated_at: "2026-01-01T00:00:00.000Z" },
  ],
};
