// components/admin/__tests__/adminEditTools.test.ts
import { availableAdminTools, type AdminToolGates } from "@/components/admin/adminEditTools";

const gates = (over: Partial<AdminToolGates> = {}): AdminToolGates => ({
  context: "nomination",
  hasPodcast: true,
  hasSpeakerIdentity: true,
  hasNomineeLookup: true,
  hasPhotoTarget: true,
  hasSpeakerSeeding: false,
  hasHostsPodcastTarget: false,
  seedNomination: true,
  legacySeed: false,
  layoutEdit: true,
  manageHosts: true,
  manageSponsors: true,
  embedMedia: true,
  addVotes: true,
  addVoterCSV: false,
  addVoterTweet: false,
  bulkNominations: false,
  ...over,
});

describe("availableAdminTools", () => {
  it("offers the nomination page exactly what its pencil can open", () => {
    expect(availableAdminTools(gates()).sort()).toEqual(
      ["add-votes", "deep-dive", "embed-media", "hosts", "layout", "manage", "replace-photo", "seed", "sponsors"].sort(),
    );
  });

  it("never offers the toggles — they are live switches, not modals", () => {
    for (const context of ["nomination", "podcast", "speaker"] as const) {
      const ids = availableAdminTools(gates({ context }));
      expect(ids).not.toContain("toggle-pledges");
      expect(ids).not.toContain("toggle-boost");
    }
  });

  it("drops Manage for a nominee its reads cannot name (no handle, no slug) but keeps Seed", () => {
    const ids = availableAdminTools(gates({ hasNomineeLookup: false }));
    expect(ids).toContain("seed");
    expect(ids).not.toContain("manage");
  });

  it("offers nothing seed-shaped on a nomination whose page never wired seeding", () => {
    const ids = availableAdminTools(gates({ seedNomination: false }));
    expect(ids).not.toContain("seed");
    expect(ids).not.toContain("manage");
  });

  it("podcast: seed and manage, and no embed/deep-dive (the Manage modal owns those there)", () => {
    const ids = availableAdminTools(
      gates({ context: "podcast", layoutEdit: false, manageHosts: false, manageSponsors: false, addVotes: false, bulkNominations: true, addVoterCSV: true, addVoterTweet: true }),
    );
    expect(ids).toEqual(expect.arrayContaining(["seed", "manage", "bulk-create", "add-csv", "add-tweet"]));
    expect(ids).not.toContain("embed-media");
    expect(ids).not.toContain("deep-dive");
    expect(ids).not.toContain("layout");
  });

  it("speaker: seed/manage only when the profile carries both keys", () => {
    const base = { context: "speaker" as const, layoutEdit: false, manageHosts: false, manageSponsors: false, addVotes: false, seedNomination: false };
    expect(availableAdminTools(gates({ ...base, hasSpeakerSeeding: false }))).not.toContain("seed");
    const ids = availableAdminTools(gates({ ...base, hasSpeakerSeeding: true, hasHostsPodcastTarget: true }));
    expect(ids).toEqual(expect.arrayContaining(["seed", "manage", "replace-photo", "hosts-podcast"]));
  });

  it("a page with nothing wired offers nothing", () => {
    expect(
      availableAdminTools({
        context: "nomination",
        hasPodcast: false,
        hasSpeakerIdentity: false,
        hasNomineeLookup: false,
        hasPhotoTarget: false,
        hasSpeakerSeeding: false,
        hasHostsPodcastTarget: false,
        seedNomination: false,
        legacySeed: false,
        layoutEdit: false,
        manageHosts: false,
        manageSponsors: false,
        embedMedia: false,
        addVotes: false,
        addVoterCSV: false,
        addVoterTweet: false,
        bulkNominations: false,
      }),
    ).toEqual([]);
  });
});
