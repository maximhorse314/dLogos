import { buildPostHogCampaignFromTemplate } from "../campaigns/posthog";
import type { PosthogDeps } from "../services/posthog/types";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  campaignType: "Lite",
  nominationPageUrl: "https://dlogos.xyz/podcasts/the-analytical-show/guests/adalovelace",
  primaryAngle: "AI and the future of computation",
  whyNowTrigger: "Anniversary of the Analytical Engine",
  communityNiche: "Tech history",
  campaignLaunchDate: "July 22, 2026",
  campaignPriority: "High",
};

/** A fake PosthogDeps recording every request; no actions pre-exist, so all 3 get created. */
function fakePosthog() {
  const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
  let nextActionId = 100;
  const deps: PosthogDeps = {
    async request(path, init) {
      calls.push({ path, init });
      if (path.startsWith("/actions/?search=")) return { results: [] } as never;
      if (path === "/actions/") {
        const body = init.body as { name: string };
        return { id: nextActionId++, name: body.name } as never;
      }
      if (path === "/dashboards/") return { id: 42, name: "SIMPLE CAMPAIGN: Ada Lovelace x The Analytical Show" } as never;
      return { id: 7, short_id: "aB3xZ", name: "insight" } as never;
    },
  };
  return { deps, calls };
}

describe("buildPostHogCampaignFromTemplate", () => {
  it("ensures the shared Actions exist, creates one dashboard, then one insight per template tiled onto it", async () => {
    const { deps, calls } = fakePosthog();

    const out = await buildPostHogCampaignFromTemplate(deps, VARS);

    const actionSearches = calls.filter((c) => c.path.startsWith("/actions/?search="));
    expect(actionSearches).toHaveLength(3);
    const actionCreates = calls.filter((c) => c.path === "/actions/");
    expect(actionCreates).toHaveLength(3);
    expect((actionCreates[0].init.body as { steps: unknown[] }).steps.length).toBeGreaterThan(0);

    const dashboardCall = calls.find((c) => c.path === "/dashboards/");
    expect(dashboardCall?.init.body).toMatchObject({
      name: "SIMPLE CAMPAIGN: Ada Lovelace x The Analytical Show",
      description: "Nomination page: https://dlogos.xyz/podcasts/the-analytical-show/guests/adalovelace",
    });

    const insightCalls = calls.filter((c) => c.path === "/insights/");
    expect(insightCalls).toHaveLength(6);
    for (const call of insightCalls) {
      const body = call.init.body as { name: string; dashboards: number[]; query: Record<string, unknown> };
      expect(body.name).toContain("Ada Lovelace x The Analytical Show");
      expect(body.name).not.toContain("[Guest Name]");
      expect(body.dashboards).toEqual([42]);
      const source = body.query.source as { properties?: { key: string; value: string }[] };
      if (source.properties) {
        expect(source.properties[0]).toMatchObject({
          key: "$current_url",
          value: "https://dlogos.xyz/podcasts/the-analytical-show/guests/adalovelace",
        });
      }
    }

    expect(out.dashboard.id).toBe(42);
    // Created in reverse of INSIGHT_TEMPLATES order (see index.ts comment) so the
    // dashboard's actual display order ends up row1 votesPerDay/dailyVisitors, row2
    // totalVotes/activeShapers, row3 funnel/topSources.
    expect(Object.keys(out.insights)).toEqual([
      "topSources",
      "funnel",
      "activeShapers",
      "totalVotes",
      "dailyVisitors",
      "votesPerDay",
    ]);
  });

  it("reuses an existing Action instead of recreating it when one already matches by name", async () => {
    const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
    const deps: PosthogDeps = {
      async request(path, init) {
        calls.push({ path, init });
        if (path.startsWith("/actions/?search=")) {
          return { results: [{ id: 999, name: "campaign: vote events" }] } as never;
        }
        if (path === "/actions/") return { id: 1, name: "created" } as never;
        if (path === "/dashboards/") return { id: 42, name: "D" } as never;
        return { id: 7, short_id: "s", name: "n" } as never;
      },
    };

    await buildPostHogCampaignFromTemplate(deps, VARS);

    const actionCreates = calls.filter((c) => c.path === "/actions/");
    // Only the 2 non-matching actions (sharer, shaping) get created; vote reuses id 999.
    expect(actionCreates).toHaveLength(2);
  });
});
