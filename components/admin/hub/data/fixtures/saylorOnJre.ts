// components/admin/hub/data/fixtures/saylorOnJre.ts
import { PROD_SNAPSHOT } from "@/lib/share-templates/fixtures/prodSnapshot";
import { nominationFamilies } from "../../candidateFamilies";
import type { HubFixture } from "./shared";

const JRE_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const JRE_SLUG = "the-joe-rogan-experience-684639a4";
const JRE_ART =
  "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&w=640&h=640&fit=crop&auto=format,compress";
const SAYLOR_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const SAYLOR_SLUG = "michael-saylor-cedb7d";
const SAYLOR_IMG = "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg";
const SLOT_BASE = "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/seo-images/share/guest/the-joe-rogan-experience-684639a4/saylor";
// Prod has slots 1,2,3,4,5,7 uploaded for this nomination (public route, 2026-08-17).
const UPLOADED = new Set([1, 2, 3, 4, 5, 7]);

export const SAYLOR_ON_JRE_FIXTURE: HubFixture = {
  entity: {
    kind: "nomination",
    key: `${JRE_ID}:${SAYLOR_ID}`,
    name: "Michael Saylor on The Joe Rogan Experience",
    href: `https://dlogos.xyz/podcasts/${JRE_SLUG}/guests/${SAYLOR_SLUG}`,
    podcast: { id: JRE_ID, slug: JRE_SLUG, name: "The Joe Rogan Experience", imageUrl: JRE_ART },
    speaker: { id: SAYLOR_ID, slug: SAYLOR_SLUG, name: "Michael Saylor", xHandle: "@saylor", imageUrl: SAYLOR_IMG },
  },
  overviewStats: [
    { id: "votes", label: "Votes", value: 333 },
    { id: "votes7d", label: "Votes, last 7 days", value: 4 },
    { id: "comments", label: "Comments", value: 41 },
    { id: "shares", label: "Shares", value: 57 },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "why_this_matters", label: "Why this matters", seeded: true },
      { id: "catalysts", label: "Catalysts", seeded: true },
      { id: "updates", label: "Updates", seeded: true },
      { id: "topics_questions", label: "Topics and questions", seeded: true },
      { id: "embedded_media", label: "Embedded media", seeded: false },
      { id: "custom_share_templates", label: "Custom share templates", seeded: true },
    ],
    lastSeededAt: "2026-08-02T19:30:00.000Z",
  },
  gallery: {
    // The prod snapshot IS this fixture's entity (Saylor on JRE), so the mock
    // gallery renders the same families the live source would compose.
    families: nominationFamilies({
      card: PROD_SNAPSHOT.nomination,
      customTitle: null,
      quotes: [...PROD_SNAPSHOT.voices.quotes],
      question: { question: PROD_SNAPSHOT.question.question, asker: PROD_SNAPSHOT.question.asker, wantCount: PROD_SNAPSHOT.question.wantCount },
      catalyst: { catalyst: PROD_SNAPSHOT.catalyst.catalyst, descriptor: PROD_SNAPSHOT.catalyst.descriptor },
      confirmedOn: PROD_SNAPSHOT.confirmed.confirmedOn,
      episode: { episodeTitle: PROD_SNAPSHOT.episode.episodeTitle, thumbnailUrl: PROD_SNAPSHOT.episode.thumbnailUrl },
      video: { thumbnailUrl: PROD_SNAPSHOT.video.thumbnailUrl, fan: PROD_SNAPSHOT.video.fan },
      priorShows: [...PROD_SNAPSHOT.journey.priorShows],
      // The mock hub shows the money families, because its whole job is to show
      // an admin what the gallery holds. The snapshot's position is prod's own,
      // which is nothing pledged: the counting families withhold and the
      // founding ask stands.
      pledgingUi: true,
      pledge: {
        totalAmountCents: PROD_SNAPSHOT.pledge.totalAmountCents,
        backerCount: PROD_SNAPSHOT.pledge.backerCount,
        backers: [...PROD_SNAPSHOT.pledge.backers],
        privateBackerCount: PROD_SNAPSHOT.pledge.privateBackerCount,
        beneficiary: PROD_SNAPSHOT.pledge.beneficiary,
      },
      pledgeBacker: { amountLabel: PROD_SNAPSHOT.pledgeBacker.amountLabel, backerName: PROD_SNAPSHOT.pledgeBacker.backerName },
    }),
    uploads: Array.from({ length: 9 }, (_, i) => {
      const slot = i + 1;
      const has = UPLOADED.has(slot);
      return { slot, imageUrl: has ? `${SLOT_BASE}/c${slot}.jpg` : null, carouselPosition: has ? [1, 2, 3, 4, 5, 7].indexOf(slot) + 1 : null };
    }),
    overrides: {},
  },
  metrics: {
    "nomination.votes": { current: 333, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300], firedOn: "2026-06-18T08:00:00.000Z" },
    "nomination.comment_featured": { current: null, fired: [] },
    "nomination.top_question": { current: 18, fired: [10], firedOn: "2026-07-03T15:00:00.000Z" },
    "nomination.catalyst_joined": { current: null, fired: [] },
    "nomination.pledge_total": { current: null, fired: [] },
  },
  history: [
    {
      id: "saylor-post-1",
      ruleKey: "nomination.votes",
      content: "300 fans want @saylor on The Joe Rogan Experience. Add your vote: https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
      cardUrl: null,
      postedAt: "2026-06-18T08:03:00.000Z",
      status: "sent",
      tweetUrl: "https://x.com/dlogosxyz/status/2",
      isTest: false,
      source: "auto",
      postedBy: null,
    },
    {
      id: "saylor-post-2",
      ruleKey: null,
      content: "Test post from the hub.",
      cardUrl: null,
      postedAt: "2026-08-10T12:00:00.000Z",
      status: "test_mode",
      tweetUrl: null,
      isTest: true,
      source: "manual",
      postedBy: "brian@dlogos.xyz",
    },
  ],
  notes: [
    { id: "saylor-note-1", body: "Saylor's team acknowledged the page on 7/30. No commitment. Keep the weekly momentum post going.", authorEmail: "brian@dlogos.xyz", createdAt: "2026-07-30T18:05:00.000Z" },
    { id: "saylor-note-2", body: "Featured the top comment from Marcus about MicroStrategy's treasury thesis.", authorEmail: "ankit@dlogos.xyz", createdAt: "2026-08-03T09:41:00.000Z" },
  ],
};
