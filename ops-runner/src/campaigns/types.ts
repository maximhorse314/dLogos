// The campaign placeholders used across every integration's templates (Linear, Drive,
// Slack, PostHog). One canonical shape, hydrated once per activation from the Airtable
// NOMINATIONS row.
export interface CampaignVars {
  campaignName: string;
  guestName: string;
  hostPodcastName: string;
  /** CONTACTS "X Handle" — when set, guest-profile resolution uses the cheaper
   *  direct-Apify-by-handle path instead of the full web-search-and-create job. */
  guestXHandle?: string;
  campaignType?: string;
  nominationPageUrl?: string;
  /** The podcast's own dLogos page (`/podcasts/{slug}`) — set once campaigns/vote resolves the real podcast. */
  podcastPageUrl?: string;
  /** The guest's speaker profile page (`/{slug}`, canonical per profiles.slug) — set once campaigns/vote resolves the real guest. */
  guestPageUrl?: string;
  /** The resolved podcast's + guest's dLogos slugs (profiles.slug / podcasts.slug) —
   *  set once campaigns/vote resolves them. Also the STABLE identity campaigns/attio
   *  keys a campaign's lists on (currently unwired from campaignActivate — see
   *  docs/tech-debt.md — but kept working so a future caller with just the two
   *  slugs can still find/create the same lists). */
  podcastSlug?: string;
  guestSlug?: string;
  campaignCta?: string;
  primaryAngle?: string;
  whyNowTrigger?: string;
  communityNiche?: string;
  campaignLaunchDate?: string;
  campaignPriority?: string;
  decayRate?: string;
  /** NOMINATIONS "Seeding Readiness" formula field — a human-readable aggregate
   *  (e.g. "0/3 ⚠️ speaker lookup not built") of the row's 3 seeding-status fields. */
  seedingReadiness?: string;
  /** Deep link to the Airtable NOMINATIONS row itself (base + table id + record id). */
  airtableRecordUrl?: string;
  /** Set once the campaign's Slack channel exists (not known at Linear-project-creation
   *  time, since the legs run in parallel) — used to re-render the Linear project
   *  overview's manual-connect notice once the channel is real. */
  slackChannelName?: string;
  slackChannelUrl?: string;
  /** Airtable record ids for the linked CONTACTS (guest) / PODCASTS rows — used to
   *  write the seeding-status checkbox back onto each row after the seeding leg
   *  finishes (see campaigns/seeding/writeSeedingStatusToAirtable.ts). Undefined only
   *  if NOMINATIONS' Guests/Podcast link field was empty. */
  guestRecordId?: string;
  podcastRecordId?: string;
}
