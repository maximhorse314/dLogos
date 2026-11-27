import { recordSupporterEvent } from "../services/resend/index";
import { __resetThrottleForTests } from "../services/resend/callResend";
import { RESEND_EVENTS } from "@/constants/resend";
import { fakeSegmentsDb } from "./helpers/fakeSegmentsDb";

// The supporter's facts are supporterFacts.ts (PGlite-tested against the SQL function it ports).
jest.mock("../services/resend/supporterFacts", () => ({
  readSupporterFacts: jest.fn(async () => ({ first_name: "V", last_name: "B", display_name: "vb", user_id: "u1", total_votes: 1, total_boosts: 0, total_comments: 0, total_shares: 0, total_questions: 0, total_topics_suggested: 0, first_campaign_supported: "Guest A on Pod B", last_campaign_supported: "Guest A on Pod B", last_guest_supported: "Guest A", last_podcast_supported: "Pod B", last_activity_at: "2026-06-25T00:00:00.000Z", total_pledges: 0 })),
}));

beforeEach(() => __resetThrottleForTests());

const payload = {
  email: "v@b.com",
  displayName: "V",
  userId: "u1",
  occurredAt: "2026-06-25T00:00:00.000Z",
  guest: { slug: "guest-a", name: "Guest A" },
  podcast: { slug: "pod-b", name: "Pod B" },
};

function makeDeps(enabled: boolean) {
  const events: any[] = [];
  const posts: any[] = [];
  const propertyCreates: any[] = [];
  const resend: any = {
    post: async (path: string, body: any) => {
      if (path === "/events/send") events.push(body);
      if (path === "/contacts") posts.push(body);
      return { data: { id: "c1" }, error: null };
    },
    segments: { create: async () => ({ data: { id: "seg" }, error: null }), remove: async () => ({}) },
    contacts: { update: async () => ({ error: null }), segments: { add: async () => ({ error: null }) } },
    contactProperties: { create: async (o: any) => { propertyCreates.push(o); return { error: null }; } },
  };
  const db = fakeSegmentsDb({ "guest:guest-a": "seg" });
  return { deps: { resend, db, enabled } as any, events, posts, propertyCreates };
}

it("no-ops when disabled", async () => {
  const { deps, posts } = makeDeps(false);
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, payload as any, deps);
  expect(posts).toHaveLength(0);
});

it("writes the contact once (with segments) and emits, without ensuring property definitions", async () => {
  const { deps, posts, events, propertyCreates } = makeDeps(true);
  await recordSupporterEvent(RESEND_EVENTS.CAMPAIGN_VOTED, payload as any, deps);
  expect(posts).toHaveLength(1);
  expect(posts[0].segments.length).toBeGreaterThan(0);
  expect(events).toHaveLength(1);
  expect(events[0].event).toBe(RESEND_EVENTS.CAMPAIGN_VOTED);
  expect(propertyCreates).toHaveLength(0); // property-ensure is deleted
  expect(posts[0].properties.supporter_type).toBe("voter");
  expect(posts[0].properties.total_votes).toBe(1);
});

it("context-less payload (no guest/podcast) yields only global segments and undefined slugs in emit", async () => {
  const { deps, posts, events } = makeDeps(true);
  const contextlessPayload = {
    email: "q@b.com",
    displayName: "Q",
    userId: "u2",
    occurredAt: "2026-06-25T00:00:00.000Z",
    guest: undefined,
    podcast: undefined,
  };
  await recordSupporterEvent(RESEND_EVENTS.TOPIC_SUGGESTED, contextlessPayload, deps);
  expect(posts).toHaveLength(1);
  // TOPIC_SUGGESTED has 2 global segments; dynamics resolve to null and are filtered
  expect(posts[0].segments.length).toBe(2);
  expect(events).toHaveLength(1);
  expect(events[0].event).toBe(RESEND_EVENTS.TOPIC_SUGGESTED);
  expect(events[0].payload.guest).toBeUndefined();
  expect(events[0].payload.podcast).toBeUndefined();
});
