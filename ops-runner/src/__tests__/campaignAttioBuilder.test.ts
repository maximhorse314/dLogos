import {
  buildAttioCampaignLists,
  findCampaignAttioLists,
  campaignListApiSlug,
} from "../campaigns/attio";
import type { AttioDeps } from "../services/attio/types";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  podcastSlug: "the-analytical-show",
  guestSlug: "ada-lovelace",
};

const PEOPLE_SLUG = campaignListApiSlug("the-analytical-show", "ada-lovelace", "people");
const ORGS_SLUG = campaignListApiSlug("the-analytical-show", "ada-lovelace", "orgs");

function fakeDeps(handler: (path: string, init: { method: string; body?: unknown }) => unknown) {
  const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
  const deps: AttioDeps = {
    async request(path, init) {
      calls.push({ path, init });
      return handler(path, init) as never;
    },
  };
  return { deps, calls };
}

/** Mimics the real Attio surface just enough for buildAttioCampaignLists:
 *  GET list-by-slug 404s (nothing exists yet), POST /v2/lists creates it,
 *  POST .../attributes creates an attribute, POST .../statuses creates a status. */
function freshWorkspaceDeps() {
  let listCounter = 0;
  return fakeDeps((path, init) => {
    if (init.method === "GET") throw new Error(`Attio API GET ${path} failed: 404`);
    if (path === "/v2/lists") {
      const body = (init.body as { data: { name: string; api_slug: string; parent_object: string } }).data;
      listCounter += 1;
      return { data: { id: { list_id: `list${listCounter}` }, api_slug: body.api_slug, name: body.name } };
    }
    if (/\/attributes$/.test(path)) {
      const body = (init.body as { data: { title: string; api_slug: string } }).data;
      return { data: { id: { attribute_id: `attr_${body.api_slug}` }, api_slug: body.api_slug } };
    }
    if (/\/statuses$/.test(path)) {
      const body = (init.body as { data: { title: string } }).data;
      return { data: { id: { status_id: `status_${body.title}` } } };
    }
    throw new Error(`unexpected call: ${path}`);
  });
}

describe("campaignListApiSlug", () => {
  it("derives a stable slug from podcast+guest slugs, guest first", () => {
    expect(campaignListApiSlug("the-analytical-show", "ada-lovelace", "people")).toBe("ada_lovelace_the_analytical_show_people");
    expect(campaignListApiSlug("the-analytical-show", "ada-lovelace", "orgs")).toBe("ada_lovelace_the_analytical_show_orgs");
  });
});

describe("buildAttioCampaignLists", () => {
  it("throws when vars.podcastSlug/guestSlug haven't been resolved yet", async () => {
    const { deps } = freshWorkspaceDeps();
    await expect(buildAttioCampaignLists(deps, { campaignName: "X", guestName: "X", hostPodcastName: "X" })).rejects.toThrow(
      /podcastSlug\/guestSlug must be resolved first/
    );
  });

  it("creates both lists (keyed on the podcast+guest slug, not the display name) and sets up their entry attributes", async () => {
    const { deps, calls } = freshWorkspaceDeps();

    const out = await buildAttioCampaignLists(deps, VARS);

    const listCreates = calls.filter((c) => c.path === "/v2/lists" && c.init.method === "POST");
    expect(listCreates).toHaveLength(2);
    const bodies = listCreates.map((c) => c.init.body as { data: { name: string; api_slug: string } });
    expect(bodies.map((b) => b.data.name)).toEqual(
      expect.arrayContaining(["Ada Lovelace x The Analytical Show - People", "Ada Lovelace x The Analytical Show - Orgs"])
    );
    expect(bodies.map((b) => b.data.api_slug)).toEqual(expect.arrayContaining([PEOPLE_SLUG, ORGS_SLUG]));
    // find-before-create checked the slug-based identity, not a name-derived one.
    expect(calls.some((c) => c.init.method === "GET" && c.path === `/v2/lists/${PEOPLE_SLUG}`)).toBe(true);
    expect(calls.some((c) => c.init.method === "GET" && c.path === `/v2/lists/${ORGS_SLUG}`)).toBe(true);

    // People list: exactly one attribute ("Status") + its 9 pipeline stages.
    const peopleAttrs = calls.filter((c) => c.path === `/v2/lists/${out.peopleList.id}/attributes`);
    expect(peopleAttrs.map((c) => (c.init.body as { data: { title: string } }).data.title)).toEqual(["Status"]);
    const peopleStatuses = calls.filter((c) => c.path.startsWith(`/v2/lists/${out.peopleList.id}/attributes/`) && c.path.endsWith("/statuses"));
    expect(peopleStatuses).toHaveLength(9);

    // Orgs list: Stage + Estimated contract value + Projected close date +
    // Close confidence + Owner, matching the reference list's shared view columns.
    const orgsAttrs = calls.filter((c) => c.path === `/v2/lists/${out.orgsList.id}/attributes`);
    expect(orgsAttrs.map((c) => (c.init.body as { data: { title: string } }).data.title)).toEqual([
      "Stage",
      "Estimated contract value",
      "Projected close date",
      "Close confidence",
      "Owner",
    ]);
    const currencyAttr = orgsAttrs.find((c) => (c.init.body as { data: { title: string } }).data.title === "Estimated contract value");
    expect((currencyAttr!.init.body as { data: { config: unknown } }).data.config).toEqual({
      currency: { default_currency_code: "USD", display_type: "narrowSymbol" },
    });
    const orgsStatuses = calls.filter((c) => c.path.startsWith(`/v2/lists/${out.orgsList.id}/attributes/`) && c.path.endsWith("/statuses"));
    expect(orgsStatuses).toHaveLength(9);
    // Same corrected pipeline (spelled "Negotiation", includes "Not Started") on both lists.
    const orgsStageTitles = orgsStatuses.map((c) => (c.init.body as { data: { title: string } }).data.title);
    expect(orgsStageTitles).toEqual(["Prospecting", "Qualification", "Meeting", "Proposal", "Negotiation", "Paused", "Won", "Lost", "Not Started"]);
  });

  it("is idempotent: re-running against existing lists creates nothing new (no attribute/status calls either)", async () => {
    const { deps, calls } = fakeDeps((path, init) => {
      if (init.method === "GET") {
        const isOrgs = path === `/v2/lists/${ORGS_SLUG}`;
        return {
          data: {
            id: { list_id: isOrgs ? "orgs1" : "people1" },
            api_slug: isOrgs ? ORGS_SLUG : PEOPLE_SLUG,
            name: isOrgs ? "... - Orgs" : "... - People",
          },
        };
      }
      throw new Error("should not create or configure anything");
    });

    const out = await buildAttioCampaignLists(deps, VARS);

    expect(calls.every((c) => c.init.method === "GET")).toBe(true);
    expect(out.peopleList.id).toBe("people1");
    expect(out.orgsList.id).toBe("orgs1");
  });
});

describe("findCampaignAttioLists", () => {
  it("returns both lists when they both exist", async () => {
    const { deps } = fakeDeps((path) => {
      const isOrgs = path === `/v2/lists/${ORGS_SLUG}`;
      return { data: { id: { list_id: isOrgs ? "orgs1" : "people1" }, api_slug: isOrgs ? ORGS_SLUG : PEOPLE_SLUG, name: "x" } };
    });
    const out = await findCampaignAttioLists(deps, "the-analytical-show", "ada-lovelace");
    expect(out).toEqual({
      peopleList: { id: "people1", apiSlug: PEOPLE_SLUG, name: "x" },
      orgsList: { id: "orgs1", apiSlug: ORGS_SLUG, name: "x" },
    });
  });

  it("returns null when either list is missing (campaign never activated)", async () => {
    const { deps } = fakeDeps((path) => {
      throw new Error(`Attio API GET ${path} failed: 404`);
    });
    expect(await findCampaignAttioLists(deps, "the-analytical-show", "ada-lovelace")).toBeNull();
  });
});
