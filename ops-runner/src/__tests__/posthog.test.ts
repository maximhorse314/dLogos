import { createDashboard, createInsight, findActionByName, createAction, createSubscription } from "../services/posthog";
import type { PosthogDeps } from "../services/posthog/types";

/** A PosthogDeps whose request() records the call and returns a canned response. */
function fakeDeps(response: unknown) {
  const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
  const deps: PosthogDeps = {
    async request(path, init) {
      calls.push({ path, init });
      return response as never;
    },
  };
  return { deps, calls };
}

describe("posthog service surface", () => {
  it("createDashboard POSTs to /dashboards/ and maps the response", async () => {
    const { deps, calls } = fakeDeps({ id: 42, name: "Campaign X" });

    const out = await createDashboard(deps, { name: "Campaign X", pinned: true });

    expect(calls[0].path).toBe("/dashboards/");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({ name: "Campaign X", pinned: true });
    expect(out).toEqual({ id: 42, name: "Campaign X" });
  });

  it("createInsight POSTs to /insights/, passes query+dashboards through, maps short_id -> shortId", async () => {
    const query = { kind: "InsightVizNode", source: { kind: "TrendsQuery", series: [] } };
    const { deps, calls } = fakeDeps({ id: 7, short_id: "aB3xZ", name: "Votes" });

    const out = await createInsight(deps, { name: "Votes", query, dashboards: [42] });

    expect(calls[0].path).toBe("/insights/");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({ name: "Votes", query, dashboards: [42] });
    expect(out).toEqual({ id: 7, shortId: "aB3xZ", name: "Votes" });
  });

  it("findActionByName GETs /actions/?search= and returns the exact-name match, or null", async () => {
    const { deps, calls } = fakeDeps({
      results: [
        { id: 1, name: "campaign: vote events" },
        { id: 2, name: "campaign: vote events (old)" },
      ],
    });

    const out = await findActionByName(deps, "campaign: vote events");

    expect(calls[0].path).toBe("/actions/?search=campaign%3A%20vote%20events");
    expect(calls[0].init.method).toBe("GET");
    expect(out).toEqual({ id: 1, name: "campaign: vote events" });

    const { deps: emptyDeps } = fakeDeps({ results: [] });
    expect(await findActionByName(emptyDeps, "campaign: vote events")).toBeNull();
  });

  it("createAction POSTs to /actions/ with name+steps and maps the response", async () => {
    const { deps, calls } = fakeDeps({ id: 5, name: "campaign: vote events" });

    const out = await createAction(deps, {
      name: "campaign: vote events",
      steps: [{ event: "quick_vote:created" }],
    });

    expect(calls[0].path).toBe("/actions/");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toEqual({
      name: "campaign: vote events",
      steps: [{ event: "quick_vote:created" }],
    });
    expect(out).toEqual({ id: 5, name: "campaign: vote events" });
  });

  it("createSubscription POSTs to /subscriptions/ with the dashboard/slack/schedule/AI-summary shape", async () => {
    const { deps, calls } = fakeDeps({ id: 9, next_delivery_date: "2026-07-22T16:00:00Z" });

    const out = await createSubscription(deps, {
      dashboardId: 1887254,
      insightIds: [10343638, 10343639],
      slackChannelId: "C0123456789",
      slackChannelName: "campaigns",
      integrationId: 117197,
      frequency: "daily",
      startDate: "2026-07-22T16:00:00Z",
      count: 1,
      summaryEnabled: true,
      summaryPromptGuide: "Emphasize trend changes.",
    });

    expect(calls[0].path).toBe("/subscriptions/");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toEqual({
      resource_type: "dashboard",
      dashboard: 1887254,
      dashboard_export_insights: [10343638, 10343639],
      target_type: "slack",
      target_value: "C0123456789|#campaigns",
      integration_id: 117197,
      frequency: "daily",
      interval: 1,
      start_date: "2026-07-22T16:00:00Z",
      count: 1,
      summary_enabled: true,
      summary_prompt_guide: "Emphasize trend changes.",
    });
    expect(out).toEqual({ id: 9, nextDeliveryDate: "2026-07-22T16:00:00Z" });
  });
});

describe("getPosthogClient", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("throws when unconfigured", () => {
    process.env = { ...OLD_ENV };
    delete process.env.POSTHOG_SERVICE_KEY;
    delete process.env.POSTHOG_PROJECT_ID;
    jest.resetModules();
    const { getPosthogClient } = require("../services/posthog");
    expect(() => getPosthogClient()).toThrow(/PostHog not configured/);
  });

  it("issues an authorized request to the environments path and maps JSON on 2xx", async () => {
    process.env = {
      ...OLD_ENV,
      POSTHOG_SERVICE_KEY: "phx_key",
      POSTHOG_PROJECT_ID: "136456",
      POSTHOG_HOST: "https://us.posthog.com",
    };
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 1, name: "D" }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getPosthogClient } = require("../services/posthog");
      const deps = getPosthogClient();

      const out = await deps.request("/dashboards/", { method: "POST", body: { name: "D" } });

      expect(out).toEqual({ id: 1, name: "D" });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://us.posthog.com/api/environments/136456/dashboards/");
      expect(init.headers.authorization).toBe("Bearer phx_key");
      expect(init.headers["content-type"]).toBe("application/json");
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });

  it("throws a status-only error (no body leak) on a non-2xx response", async () => {
    process.env = {
      ...OLD_ENV,
      POSTHOG_SERVICE_KEY: "phx_key",
      POSTHOG_PROJECT_ID: "136456",
    };
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 403, json: async () => ({ secret: "leak" }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getPosthogClient } = require("../services/posthog");
      const deps = getPosthogClient();
      const err = await deps
        .request("/insights/", { method: "POST", body: {} })
        .then(() => null)
        .catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(/403/);
      expect(err.message).not.toMatch(/leak/);
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });
});
