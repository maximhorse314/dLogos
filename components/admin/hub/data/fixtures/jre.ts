// components/admin/hub/data/fixtures/jre.ts
import { PROD_SNAPSHOT } from "@/lib/share-templates/fixtures/prodSnapshot";
import { podcastFamilies } from "../../candidateFamilies";
import type { HubFixture } from "./shared";

const JRE_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const JRE_SLUG = "the-joe-rogan-experience-684639a4";
const JRE_ART =
  "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&w=640&h=640&fit=crop&auto=format,compress";

export const JRE_FIXTURE: HubFixture = {
  entity: {
    kind: "podcast",
    key: JRE_ID,
    name: "The Joe Rogan Experience",
    href: `https://dlogos.xyz/podcasts/${JRE_SLUG}`,
    podcast: { id: JRE_ID, slug: JRE_SLUG, name: "The Joe Rogan Experience", imageUrl: JRE_ART },
  },
  latestGuestName: "DataRepublican (small r)",
  overviewStats: [
    { id: "votes", label: "Votes across nominations", value: 3120 },
    { id: "votes7d", label: "Votes, last 7 days", value: 61 },
    { id: "nominations", label: "Guests nominated", value: 218 },
    { id: "top", label: "Top guest", value: "Richard Heart, 1,186 votes" },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "hero", label: "Hero copy", seeded: true },
      { id: "categories", label: "Categories", seeded: true },
      { id: "embedded_media", label: "Embedded media", seeded: false },
      { id: "episode_taxonomy", label: "Episode taxonomy", seeded: false },
    ],
    lastSeededAt: "2026-07-29T14:02:00.000Z",
  },
  gallery: {
    families: podcastFamilies(PROD_SNAPSHOT.podcast),
    uploads: Array.from({ length: 9 }, (_, i) => ({ slot: i + 1, imageUrl: null, carouselPosition: null })),
    overrides: {},
  },
  metrics: {
    "podcast.votes": { current: 3120, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000], firedOn: "2026-05-02T09:12:00.000Z" },
    "podcast.momentum": { current: 61, fired: [25, 50], firedOn: "2026-08-14T18:40:00.000Z" },
    "podcast.leaderboard": { current: null, fired: [] },
    // A rung recorded with nothing to show for it: the poster refused to re-send
    // it because the first attempt never resolved. The prototype carries one so
    // the state is visible before anyone meets it in production.
    "podcast.new_nomination": {
      current: 86,
      fired: [5],
      firedOn: "2026-06-02T10:00:00.000Z",
      firedNote: "prior attempt unresolved: post jre-post-0 is ambiguous",
    },
    "podcast.nominations": { current: 218, fired: [5, 10, 25, 50], firedOn: "2026-03-11T11:00:00.000Z" },
  },
  history: [
    {
      id: "jre-post-0",
      ruleKey: "podcast.new_nomination",
      content: "Bryan Johnson is now nominated for The Joe Rogan Experience with 5 votes. Add yours: https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4",
      cardUrl: null,
      postedAt: "2026-06-02T10:00:41.000Z",
      // The send left the worker and never answered, so nobody knows whether it
      // is on X. This is the row "Mark posted" and "Retry" exist for.
      status: "ambiguous",
      tweetUrl: null,
      isTest: false,
      source: "auto",
      postedBy: null,
    },
    {
      id: "jre-post-1",
      ruleKey: "podcast.momentum",
      content: "50 votes this week for guests on The Joe Rogan Experience. See the board: https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4",
      cardUrl: null,
      postedAt: "2026-08-14T18:41:12.000Z",
      status: "sent",
      tweetUrl: "https://x.com/dlogosxyz/status/1",
      isTest: false,
      source: "auto",
      postedBy: null,
    },
  ],
  notes: [
    { id: "jre-note-1", body: "Producer replied on 8/12. Wants a one-pager of the top 5 guests before the next call.", authorEmail: "brian@dlogos.xyz", createdAt: "2026-08-12T16:20:00.000Z" },
  ],
};
