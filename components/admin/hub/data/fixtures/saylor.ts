// components/admin/hub/data/fixtures/saylor.ts
import { PROD_SNAPSHOT } from "@/lib/share-templates/fixtures/prodSnapshot";
import { speakerFamilies } from "../../candidateFamilies";
import type { HubFixture } from "./shared";

const SAYLOR_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const SAYLOR_SLUG = "michael-saylor-cedb7d";
const SAYLOR_IMG = "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg";

export const SAYLOR_FIXTURE: HubFixture = {
  entity: {
    kind: "speaker",
    key: SAYLOR_ID,
    name: "Michael Saylor",
    href: `https://dlogos.xyz/profiles/${SAYLOR_SLUG}`,
    speaker: { id: SAYLOR_ID, slug: SAYLOR_SLUG, name: "Michael Saylor", xHandle: "@saylor", imageUrl: SAYLOR_IMG },
  },
  overviewStats: [
    { id: "votes", label: "Votes across shows", value: 403 },
    // Deliberately null: the speaker read has no 7-day window, and the hub has to
    // say "unknown" for it rather than draw a 0 nobody measured.
    { id: "votes7d", label: "Votes, last 7 days", value: null },
    { id: "shows", label: "Shows nominated on", value: 7 },
    { id: "top", label: "Top show", value: "The Joe Rogan Experience, 333 votes" },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "bio", label: "Bio", seeded: true },
      { id: "socials", label: "Socials", seeded: true },
      { id: "speaker_categories", label: "Categories", seeded: false },
      { id: "embedded_media", label: "Embedded media", seeded: false },
    ],
    lastSeededAt: "2026-07-21T10:15:00.000Z",
  },
  gallery: {
    families: speakerFamilies(PROD_SNAPSHOT.speaker, PROD_SNAPSHOT.saylorMomentum),
    uploads: Array.from({ length: 9 }, (_, i) => ({ slot: i + 1, imageUrl: null, carouselPosition: null })),
    overrides: {},
  },
  metrics: {
    "speaker.votes": { current: 403, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300], firedOn: "2026-06-18T08:00:00.000Z" },
    "speaker.momentum": { current: 6, fired: [] },
    "speaker.new_show": { current: 7, fired: [2, 3, 5], firedOn: "2026-05-30T12:00:00.000Z" },
  },
  history: [],
  notes: [],
};
