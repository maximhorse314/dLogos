import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS, DYNAMIC_SEGMENTS, EVENT_REGISTRY, RESEND_EVENTS, BASE_AUTOMATIONS } from "@/constants/resend";
import type { SupporterPayload } from "@/constants/resend";

const SAMPLE: SupporterPayload = {
  email: "a@b.com",
  firstName: "Mike",
  lastName: "Saylor",
  displayName: "Mike S.",
  userId: "u1",
  occurredAt: "2026-06-24T00:00:00.000Z",
  guest: { slug: "michael-saylor-ab12cd", name: "Michael Saylor" },
  podcast: { slug: "joe-rogan-experience", name: "Joe Rogan Experience" },
};

describe("resend registry", () => {
  it("has unique, valid property defs", () => {
    const keys = CONTACT_PROPERTIES.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of CONTACT_PROPERTIES) {
      expect(["string", "number"]).toContain(p.type);
      expect(p.key).toMatch(/^[a-z0-9_]{1,50}$/);
    }
  });

  it("EventEffect entries carry no per-event properties fn", () => {
    for (const entry of Object.values(EVENT_REGISTRY)) {
      expect((entry as any).properties).toBeUndefined();
    }
  });

  it("has unique global segment keys AND names", () => {
    const keys = Object.values(GLOBAL_SEGMENTS).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    const names = Object.values(GLOBAL_SEGMENTS).map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("dynamic segment descriptors are deterministic", () => {
    for (const make of Object.values(DYNAMIC_SEGMENTS)) {
      expect(make(SAMPLE)).toEqual(make(SAMPLE));
    }
  });

  it("comment.added is wired with commenter + supporter segments", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.COMMENT_ADDED];
    expect(entry).toBeDefined();
    expect(entry.resendEvent).toBe(RESEND_EVENTS.COMMENT_ADDED);
    const globalKeys = entry.globalSegments.map((s) => s.key);
    expect(globalKeys).toEqual([GLOBAL_SEGMENTS.ALL_COMMENTERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
    expect(entry.dynamicSegments).toEqual(["campaignCommenters", "podcast", "guest"]);
    // the campaignCommenters factory is deterministic and full-context
    const seg = DYNAMIC_SEGMENTS.campaignCommenters(SAMPLE);
    expect(seg).not.toBeNull();
    expect(seg!.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:commenters");
    expect(seg!.name).toBe("Michael Saylor × Joe Rogan Experience — Commenters");
  });

  it("campaign.boosted is wired with booster + supporter segments", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_BOOSTED];
    expect(entry).toBeDefined();
    expect(entry.resendEvent).toBe(RESEND_EVENTS.CAMPAIGN_BOOSTED);
    expect(entry.globalSegments.map((s) => s.key)).toEqual([
      GLOBAL_SEGMENTS.ALL_BOOSTERS.key,
      GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key,
    ]);
    expect(entry.dynamicSegments).toEqual(["campaignBoosters", "podcast", "guest"]);
    const seg = DYNAMIC_SEGMENTS.campaignBoosters(SAMPLE);
    expect(seg).not.toBeNull();
    expect(seg!.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:boosters");
    expect(seg!.name).toBe("Michael Saylor × Joe Rogan Experience — Boosters");
  });

  it("campaign.shared is wired with sharer + supporter segments", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_SHARED];
    expect(entry).toBeDefined();
    expect(entry.resendEvent).toBe(RESEND_EVENTS.CAMPAIGN_SHARED);
    expect(entry.globalSegments.map((s) => s.key)).toEqual([
      GLOBAL_SEGMENTS.ALL_SHARERS.key,
      GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key,
    ]);
    expect(entry.dynamicSegments).toEqual(["campaignSharers", "podcast", "guest"]);
    const seg = DYNAMIC_SEGMENTS.campaignSharers(SAMPLE);
    expect(seg).not.toBeNull();
    expect(seg!.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:sharers");
    expect(seg!.name).toBe("Michael Saylor × Joe Rogan Experience — Sharers");
  });

  it("every event references only valid events, segments + property keys", () => {
    const knownEvents = new Set<string>(Object.values(RESEND_EVENTS));
    const propCatalog = new Set(CONTACT_PROPERTIES.map((p) => p.key));
    const globalKeys = new Set<string>(Object.values(GLOBAL_SEGMENTS).map((s) => s.key));
    for (const [name, entry] of Object.entries(EVENT_REGISTRY)) {
      expect(knownEvents.has(name)).toBe(true);
      expect(entry.resendEvent).toBe(name);
      for (const g of entry.globalSegments) expect(globalKeys.has(g.key as string)).toBe(true);
      for (const k of entry.dynamicSegments) expect(DYNAMIC_SEGMENTS[k]).toBeDefined();
    }
  });

  it("base automations reference valid events", () => {
    const events = new Set<string>(Object.values(RESEND_EVENTS));
    expect(BASE_AUTOMATIONS.length).toBeGreaterThan(0);
    for (const a of BASE_AUTOMATIONS) {
      expect(events.has(a.triggerEvent)).toBe(true);
      expect(a.key).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it("guest/podcast factories return null when context is absent", () => {
    const noCtx = { ...SAMPLE, guest: undefined, podcast: undefined };
    expect(DYNAMIC_SEGMENTS.guest(noCtx)).toBeNull();
    expect(DYNAMIC_SEGMENTS.podcast(noCtx)).toBeNull();
    expect(DYNAMIC_SEGMENTS.campaignVoters(noCtx)).toBeNull();
  });

  it("campaignQuestionAskers is scope-aware", () => {
    const both = SAMPLE;
    const podOnly = { ...SAMPLE, guest: undefined };
    const guestOnly = { ...SAMPLE, podcast: undefined };
    const none = { ...SAMPLE, guest: undefined, podcast: undefined };
    expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(both)).toEqual({
      key: "campaign:michael-saylor-ab12cd_joe-rogan-experience:question_askers",
      name: "Michael Saylor × Joe Rogan Experience — Question Askers",
    });
    expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(podOnly)).toEqual({
      key: "podcast:joe-rogan-experience:question_askers",
      name: "Joe Rogan Experience — Question Askers",
    });
    expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(guestOnly)).toEqual({
      key: "guest:michael-saylor-ab12cd:question_askers",
      name: "Michael Saylor — Question Askers",
    });
    expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(none)).toBeNull();
  });

  it("campaignTopicSuggesters is scope-aware", () => {
    const both = SAMPLE;
    const podOnly = { ...SAMPLE, guest: undefined };
    const guestOnly = { ...SAMPLE, podcast: undefined };
    const none = { ...SAMPLE, guest: undefined, podcast: undefined };
    expect(DYNAMIC_SEGMENTS.campaignTopicSuggesters(both)).toEqual({
      key: "campaign:michael-saylor-ab12cd_joe-rogan-experience:topic_suggesters",
      name: "Michael Saylor × Joe Rogan Experience — Topic Suggesters",
    });
    expect(DYNAMIC_SEGMENTS.campaignTopicSuggesters(podOnly)).toEqual({
      key: "podcast:joe-rogan-experience:topic_suggesters",
      name: "Joe Rogan Experience — Topic Suggesters",
    });
    expect(DYNAMIC_SEGMENTS.campaignTopicSuggesters(guestOnly)).toEqual({
      key: "guest:michael-saylor-ab12cd:topic_suggesters",
      name: "Michael Saylor — Topic Suggesters",
    });
    expect(DYNAMIC_SEGMENTS.campaignTopicSuggesters(none)).toBeNull();
  });

  it("question.asked and topic.suggested are wired", () => {
    const q = EVENT_REGISTRY[RESEND_EVENTS.QUESTION_ASKED];
    expect(q.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.ALL_QUESTION_ASKERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
    expect(q.dynamicSegments).toEqual(["campaignQuestionAskers", "podcast", "guest"]);
    const t = EVENT_REGISTRY[RESEND_EVENTS.TOPIC_SUGGESTED];
    expect(t.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.ALL_TOPIC_SUGGESTERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
    expect(t.dynamicSegments).toEqual(["campaignTopicSuggesters", "podcast", "guest"]);
  });

  it("newsletter.subscribed is wired with only the Newsletter Subscribers global", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.NEWSLETTER_SUBSCRIBED];
    expect(entry).toBeDefined();
    expect(entry.resendEvent).toBe(RESEND_EVENTS.NEWSLETTER_SUBSCRIBED);
    expect(entry.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.NEWSLETTER_SUBSCRIBERS.key]);
    expect(entry.dynamicSegments).toEqual([]);
  });
});
