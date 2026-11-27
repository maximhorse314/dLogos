jest.mock("../services/resend/supporterFacts", () => ({
  ...jest.requireActual("../services/resend/supporterFacts"),
  readSupporterFacts: jest.fn(),
}));

import { buildSupporterResendContactProperties } from "../services/resend/enrich";
import { NO_SUPPORTER_FACTS, readSupporterFacts } from "../services/resend/supporterFacts";
import { PROP, SUPPORTER_TYPES } from "@/constants/resend";

// The facts themselves are supporterFacts.ts, run against the SQL function it ports on PGlite
// (pglite/supporterFacts.pglite.ts). Here: how they become the contact's properties.
const deps = { resend: {} as never, db: {} as never, enabled: true };
const facts = (over: Partial<typeof NO_SUPPORTER_FACTS>) => ({ ...NO_SUPPORTER_FACTS, ...over });

beforeEach(() => jest.clearAllMocks());

it("maps the supporter's facts to the full property set and derives supporter_type", async () => {
  (readSupporterFacts as jest.Mock).mockResolvedValue(
    facts({
      first_name: "Mike", last_name: "Saylor", display_name: "mikes", user_id: "u1",
      total_votes: 2, total_comments: 1,
      first_campaign_supported: "Michael Saylor on JRE", last_campaign_supported: "Michael Saylor on JRE",
      last_guest_supported: "Michael Saylor", last_podcast_supported: "JRE", last_activity_at: "2026-06-25T00:00:00.000Z",
    }),
  );
  const out = await buildSupporterResendContactProperties({ email: "a@b.com", profileId: "u1" }, deps);
  expect((readSupporterFacts as jest.Mock).mock.calls[0][1]).toEqual({ email: "a@b.com", profileId: "u1" });
  expect(out.firstName).toBe("Mike");
  expect(out.lastName).toBe("Saylor");
  expect(out.properties[PROP.SUPPORTER_TYPE]).toBe(SUPPORTER_TYPES.COMMENTER); // comment outranks vote in linear ranking
  expect(out.properties[PROP.TOTAL_VOTES]).toBe(2);
  expect(out.properties[PROP.LAST_PODCAST_SUPPORTED]).toBe("JRE");
  expect(out.properties[PROP.USER_ID]).toBe("u1");
});

it("someone dLogos knows nothing about reads as a newsletter subscriber with zeros", async () => {
  (readSupporterFacts as jest.Mock).mockResolvedValue(NO_SUPPORTER_FACTS);
  const out = await buildSupporterResendContactProperties({ email: "new@b.com", profileId: null }, deps);
  expect(out.properties[PROP.SUPPORTER_TYPE]).toBe(SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER);
  expect(out.properties[PROP.TOTAL_VOTES]).toBe(0);
  expect(out.properties[PROP.FIRST_CAMPAIGN_SUPPORTED]).toBe("");
});

/**
 * `PROP.TOTAL_PLEDGES` was provisioned on every Resend contact in P3 and written by NOTHING, so a
 * segment on `total_pledges > 0` matched nobody. It carries the affirmed-pledge count.
 */
it("carries the affirmed-pledge count", async () => {
  (readSupporterFacts as jest.Mock).mockResolvedValue(facts({ total_pledges: 3 }));
  const out = await buildSupporterResendContactProperties({ email: "a@b.com", profileId: "u1" }, deps);
  expect(out.properties[PROP.TOTAL_PLEDGES]).toBe(3);
});

/**
 * A MARKETING PROPERTY MUST NOT BE ABLE TO FAIL THE EVENT. The enrichment's real job is the
 * contact upsert, so an unreadable snapshot degrades to the properties' own fallbacks.
 */
it("degrades to zeros on a read error rather than failing the enrichment", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  (readSupporterFacts as jest.Mock).mockRejectedValue(new Error("boom"));
  const out = await buildSupporterResendContactProperties({ email: "a@b.com", profileId: "u1" }, deps);
  expect(out.properties[PROP.TOTAL_PLEDGES]).toBe(0);
  expect(out.properties[PROP.TOTAL_VOTES]).toBe(0);
  expect(error).toHaveBeenCalled();
  error.mockRestore();
});
