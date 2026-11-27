import {
  BASE_AUTOMATIONS,
  CONTACT_PROPERTIES,
  DYNAMIC_SEGMENTS,
  EVENT_REGISTRY,
  GLOBAL_SEGMENTS,
  PROP,
  RESEND_EVENTS,
} from "@/constants/resend";
import type { SupporterPayload } from "@/constants/resend";

/**
 * `constants/resend/` is a SHARED CONTRACT directory: ops-runner imports it through
 * `ops-runner/src/shared.ts`, and its own registry suite runs under ops-runner's
 * jest, whose CI trigger is `workflow_dispatch` only. So a change made from the
 * app side is verified by nothing unless someone dispatches that workflow by hand.
 * This suite is the app-side half, covering the CAMPAIGN_PLEDGED wiring added in
 * P3 against the same invariants ops-runner asserts generically.
 *
 * Lives under `__tests__/` rather than in `constants/resend/__tests__/` on
 * purpose: `ops-runner/tsconfig.json` includes `../constants/resend/**\/*.ts`, so a
 * test file in that directory would be pulled into the worker's tsc program.
 */

const SAMPLE: SupporterPayload = {
  email: "backer@example.com",
  occurredAt: "2026-08-12T00:00:00.000Z",
  guest: { slug: "michael-saylor-ab12cd", name: "Michael Saylor" },
  podcast: { slug: "joe-rogan-experience", name: "Joe Rogan Experience" },
};

describe("CAMPAIGN_PLEDGED — the marketing tier only", () => {
  it("is a registered event name", () => {
    expect(RESEND_EVENTS.CAMPAIGN_PLEDGED).toBe("campaign.pledged");
  });

  it("is wired with the pledger + high-intent globals and the campaign segments", () => {
    const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_PLEDGED];

    expect(entry).toBeDefined();
    expect(entry.resendEvent).toBe(RESEND_EVENTS.CAMPAIGN_PLEDGED);
    expect(entry.globalSegments.map((s) => s.key)).toEqual([
      GLOBAL_SEGMENTS.ALL_PLEDGERS.key,
      GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key,
    ]);
    expect(entry.dynamicSegments).toEqual(["campaignPledgers", "podcast", "guest"]);
  });

  it("derives a deterministic, scope-aware pledger segment", () => {
    const both = DYNAMIC_SEGMENTS.campaignPledgers(SAMPLE);
    expect(both).toEqual({
      key: "campaign:michael-saylor-ab12cd_joe-rogan-experience:pledgers",
      name: "Michael Saylor × Joe Rogan Experience — Pledgers",
    });
    // Deterministic: the key is the cache key in `resend_segments`, so two calls
    // that disagreed would mint a duplicate segment in Resend.
    expect(DYNAMIC_SEGMENTS.campaignPledgers(SAMPLE)).toEqual(both);

    expect(DYNAMIC_SEGMENTS.campaignPledgers({ ...SAMPLE, guest: undefined })).toEqual({
      key: "podcast:joe-rogan-experience:pledgers",
      name: "Joe Rogan Experience — Pledgers",
    });
    expect(
      DYNAMIC_SEGMENTS.campaignPledgers({ ...SAMPLE, guest: undefined, podcast: undefined })
    ).toBeNull();
  });

  it("declares its base automation against a real event", () => {
    // `automations.ts` only DECLARES: the system does not create automations or
    // templates, the marketing team owns them in the Resend dashboard. So the
    // strongest check available is that the declaration exists and points at an
    // event that exists.
    const declared = BASE_AUTOMATIONS.find(
      (a) => a.triggerEvent === RESEND_EVENTS.CAMPAIGN_PLEDGED
    );
    expect(declared).toBeDefined();
    expect(declared!.key).toMatch(/^[a-z0-9_]+$/);
  });

  it("tells marketing in the declaration itself not to restate the money terms", () => {
    const declared = BASE_AUTOMATIONS.find(
      (a) => a.triggerEvent === RESEND_EVENTS.CAMPAIGN_PLEDGED
    );
    // The receipt is durable money mail from podcast_pledge_communications. An
    // automation restating the amount or the charge terms would be a second,
    // unversioned, unrecorded statement of them.
    expect(declared!.purpose).toMatch(/marketing only/i);
  });

  it("adds a total_pledges contact property to the catalog", () => {
    const keys = CONTACT_PROPERTIES.map((p) => p.key);
    expect(keys).toContain(PROP.TOTAL_PLEDGES);
    expect(new Set(keys).size).toBe(keys.length);
    const def = CONTACT_PROPERTIES.find((p) => p.key === PROP.TOTAL_PLEDGES)!;
    expect(def.type).toBe("number");
    expect(def.key).toMatch(/^[a-z0-9_]{1,50}$/);
  });

  it("keeps global segment keys and names unique after the addition", () => {
    // bootstrap-resend reconciles on both, so a collision on either would make
    // provisioning ambiguous.
    const keys = Object.values(GLOBAL_SEGMENTS).map((s) => s.key);
    const names = Object.values(GLOBAL_SEGMENTS).map((s) => s.name);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps every registry entry pointing at a known event and known segments", () => {
    const knownEvents = new Set<string>(Object.values(RESEND_EVENTS));
    const globalKeys = new Set<string>(Object.values(GLOBAL_SEGMENTS).map((s) => s.key));

    for (const [name, entry] of Object.entries(EVENT_REGISTRY)) {
      expect(knownEvents.has(name)).toBe(true);
      expect(entry.resendEvent).toBe(name);
      for (const g of entry.globalSegments) expect(globalKeys.has(g.key)).toBe(true);
      for (const k of entry.dynamicSegments) expect(DYNAMIC_SEGMENTS[k]).toBeDefined();
    }
  });
});
