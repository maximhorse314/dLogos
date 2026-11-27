const loadProfile = jest.fn();
const startProfileReads = jest.fn();

jest.mock("../pageData", () => ({ createProfileData: () => ({}) }));
jest.mock("../firstWave", () => ({ startProfileReads: (slug: string) => startProfileReads(slug) }));
jest.mock("../loaders", () => ({ loadProfile: (slug: string) => loadProfile(slug) }));
jest.mock("../loaders/speaker", () => ({ BOARD_PAGE_SIZE: 12 }));
jest.mock("@/app/(standalone)/nominate/_lib/state", () => ({
  nominateFlowHref: ({ entry, guest, returnTo }: { entry: string; guest?: string; returnTo: string }) =>
    `/nominate?entry=${entry}${guest ? `&guest=${guest}` : ""}&returnTo=${encodeURIComponent(returnTo)}`,
}));

import { buildProfilePageModel, defaultViewOf, loadProfilePageModel } from "../pageModel";

const PROFILE = {
  id: "prof-1",
  username: "ada",
  slug: "ada-lovelace-abc123",
  first_name: "Ada",
  last_name: "Lovelace",
  custom_title: null,
  x_handle: "@ada",
  bio: null,
  image_url: null,
  website: null,
  node_type: "kol",
  page_config: null,
  social_links: [],
  categories: [],
  tags: [],
  isRegistered: true,
} as never;

const withConfig = (page_config: unknown, node_type = "kol") => ({ ...(PROFILE as object), page_config, node_type }) as never;

describe("the profile page model", () => {
  it("renders the default view from the gate alone: override, else node_type", () => {
    expect(defaultViewOf(PROFILE)).toBe("speaker");
    expect(defaultViewOf(withConfig(null, "fan"))).toBe("fan");
    expect(defaultViewOf(withConfig({ view_override: "fan" }))).toBe("fan");
    expect(buildProfilePageModel({ profile: withConfig({ view_override: "fan" }), routeSlug: "ada-lovelace-abc123" }).viewSource).toBe("override");
  });

  it("is request-free: no viewer, device or query state, the default URL state and the site origin", () => {
    const model = buildProfilePageModel({ profile: PROFILE, routeSlug: "ada-lovelace-abc123" }) as unknown as Record<string, unknown>;
    for (const key of ["isSignedIn", "isOwner", "viewerProfileId", "viewerEmail", "isMobile", "boardPage", "activityTab"]) {
      expect(model).not.toHaveProperty(key);
    }
    expect(model.searchParams).toEqual({});
    expect(model.boardCount).toBe(12);
    expect(model.returnTo).toBe("/profiles/ada-lovelace-abc123");
  });

  it("a forced view keeps its ?v= through the flow", () => {
    const model = buildProfilePageModel({ profile: PROFILE, routeSlug: "ada-lovelace-abc123", forced: "fan" });
    expect(model.view).toBe("fan");
    expect(model.viewSource).toBe("param");
    expect(model.returnTo).toBe("/profiles/ada-lovelace-abc123?v=fan");
    expect(model.sections).toEqual([]);
  });

  it("a ?v= naming the default view is the default model; a miss is null", async () => {
    loadProfile.mockResolvedValueOnce(PROFILE);
    const model = await loadProfilePageModel("ada-lovelace-abc123", "speaker");
    expect(model?.viewSource).toBe("auto");
    expect(startProfileReads).toHaveBeenCalledWith("ada-lovelace-abc123");
    loadProfile.mockResolvedValueOnce(null);
    await expect(loadProfilePageModel("nope-000000")).resolves.toBeNull();
  });
});
