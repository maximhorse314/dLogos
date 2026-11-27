// Mock undici so the module-level `new Agent()` doesn't fail in jsdom (no ReadableStream)
jest.mock("undici", () => ({
  fetch: jest.fn(),
  Agent: jest.fn().mockImplementation(() => ({})),
}));

// Mock apiSecurity to avoid Supabase initialization at module load time
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(),
  withApiSecurity: jest.fn(),
}));

import {
  buildPostHogQueryForTotalVotes,
  buildPostHogQueryForActiveShapers,
  buildPostHogQueryForUniqueVoters,
  buildPostHogQueryForSignups,
} from "@/legacy/to-port/api/v2/metrics/index";

describe("metrics query builders", () => {
  it("counts the real vote event and scopes to the host allowlist", () => {
    const q = buildPostHogQueryForTotalVotes(7, false);
    expect(q).toContain("engage_quick_vote:created");
    expect(q).toContain("properties.$host IN ('dlogos.xyz')");
    expect(q).not.toContain("= 'dlogos.xyz'"); // old single-host equality gone
  });
  it("active shapers spans the full shaping vocabulary", () => {
    const q = buildPostHogQueryForActiveShapers(7, false);
    expect(q).toContain("engage_quick_vote:created");
    expect(q).toContain("share_v1:guest_share");
    expect(q).toContain("share_v1:content_share");
    expect(q).toContain("COUNT(DISTINCT person_id)");
  });
  it("unique voters counts distinct people over vote events", () => {
    const q = buildPostHogQueryForUniqueVoters(7, false);
    expect(q).toContain("count(DISTINCT person_id)");
    expect(q).toContain("engage_quick_vote:created");
  });
  it("signups counts the signup event", () => {
    const q = buildPostHogQueryForSignups(7, false);
    expect(q).toContain("auth_v1:signup_success");
  });
});

import { buildPostHogQueryForFunnel, buildAcquisitionQueries } from "@/legacy/to-port/api/v2/metrics/index";

describe("funnel + acquisition builders", () => {
  it("builds a single funnel query with a distinct count per step", () => {
    const q = buildPostHogQueryForFunnel(7);
    expect(q).toContain("$pageview");
    expect(q).toContain("engage_quick_vote:created");
    expect(q).toContain("auth_v1:signup_success");
    expect(q).toContain("share_v1:guest_share");
    expect(q).toContain("DISTINCT");
    expect(q).toContain("properties.$host IN ('dlogos.xyz')");
  });
  it("builds acquisition sub-queries scoped to host + window", () => {
    const qs = buildAcquisitionQueries(30);
    expect(qs.sources).toContain("utm_source");
    expect(qs.referrers).toContain("$referring_domain");
    expect(qs.daily).toContain("toDate(timestamp)");
    expect(qs.topPodcasts).toContain("podcast_id");
    expect(qs.sources).toContain("properties.$host IN ('dlogos.xyz')");
  });
});
