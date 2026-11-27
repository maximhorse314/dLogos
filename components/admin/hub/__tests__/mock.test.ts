// components/admin/hub/__tests__/mock.test.ts
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

function make(announce = jest.fn()) {
  return { src: createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz", announce }), announce };
}

describe("mock hub data source", () => {
  it("serves all three kinds and labels itself as mock", async () => {
    const { src } = make();
    for (const kind of ["podcast", "speaker", "nomination"] as const) {
      const e = fixtureFor(kind).entity;
      const o = await src.overview(e);
      expect(o.stats.length).toBe(6);
      const m = await src.milestones(e);
      expect(m.rules.every((r) => r.ruleKey.startsWith(kind + "."))).toBe(true);
    }
    expect(src.sourceLabel).toMatch(/Mock/);
  });

  it("appends notes with the admin's email and a timestamp, newest first", async () => {
    const { src } = make();
    const e = fixtureFor("podcast").entity;
    const before = await src.notes(e);
    const note = await src.addNote(e, "Booked a call with the producer.");
    expect(note.authorEmail).toBe("ankit@dlogos.xyz");
    expect(new Date(note.createdAt).getTime()).toBeGreaterThan(0);
    const after = await src.notes(e);
    expect(after.length).toBe(before.length + 1);
    expect(after[0].id).toBe(note.id);
  });

  it("a mock post is recorded as mock, a test post as test, and neither claims it was sent", async () => {
    const { src } = make();
    const e = fixtureFor("nomination").entity;
    const real = await src.post(e, { text: "hello", cardUrl: null, ruleKey: null, test: false });
    expect(real.post.status).toBe("mock");
    const test = await src.post(e, { text: "hello", cardUrl: null, ruleKey: "nomination.votes", test: true });
    expect(test.post.status).toBe("test_mode");
    const view = await src.milestones(e);
    expect(view.history[0].id).toBe(test.post.id);
    expect(view.history.some((p) => p.status === "sent" && p.id === real.post.id)).toBe(false);
  });

  it("uploads and removals mutate the slot", async () => {
    const { src } = make();
    const e = fixtureFor("speaker").entity;
    const file = new File(["x"], "c.jpg", { type: "image/jpeg" });
    await src.saveUpload(e, 3, file);
    let g = await src.cards(e);
    expect(g.uploads.find((u) => u.slot === 3)?.imageUrl).toBeTruthy();
    await src.removeUpload(e, 3);
    g = await src.cards(e);
    expect(g.uploads.find((u) => u.slot === 3)?.imageUrl).toBeNull();
  });

  it("milestone override + mute persist per rule and the state honours the fixture metrics", async () => {
    const { src } = make();
    const e = fixtureFor("nomination").entity;
    await src.saveMilestoneOverride(e, "nomination.votes", { override: "custom", muted: true });
    const view = await src.milestones(e);
    const votes = view.rules.find((r) => r.ruleKey === "nomination.votes")!;
    expect(votes.override).toBe("custom");
    expect(votes.muted).toBe(true);
    expect(votes.current).toBe(333);
    expect(votes.firedAt).toBe(300);
    expect(votes.nextAt).toBe(500);
  });

  /**
   * Both of these resolve a REAL post on X, and the mock has no post on X to
   * resolve. Writing "sent" into the mock history would teach a reader that a
   * paste here changes something, which is the one thing a prototype must not
   * do about the public account.
   */
  it("mark posted and retry announce what they would do, and change nothing", async () => {
    const announce = jest.fn();
    const src = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz", announce });
    const entity = fixtureFor("podcast").entity;
    const before = await src.milestones(entity);

    const marked = await src.markPosted(entity, "p1", "https://x.com/dlogosxyz/status/123");
    expect(marked).toMatch(/Nothing was changed/);
    expect(announce).toHaveBeenCalledWith(marked);
    expect(marked).toContain("p1");

    const retried = await src.retryPost(entity, "p1");
    expect(retried).toMatch(/Nothing was sent/);
    expect(announce).toHaveBeenCalledWith(retried);

    const after = await src.milestones(entity);
    expect(after.history).toEqual(before.history);
  });

  it("keeps a nomination's causes in memory: fill a slot, change Chosen by, remove", async () => {
    const { src } = make();
    const e = fixtureFor("nomination").entity;
    const [org] = await src.causeOrganizations();

    expect((await src.causes(e)).causes).toEqual([]);
    await src.saveCause(e, { position: 2, organizationId: org.id, chosenBy: "dlogos" });
    let rows = (await src.causes(e)).causes;
    expect(rows.map((r) => [r.position, r.organization_id, r.chosen_by])).toEqual([[2, org.id, "dlogos"]]);

    await src.saveCause(e, { position: 2, organizationId: org.id, chosenBy: "fans" });
    rows = (await src.causes(e)).causes;
    expect(rows.map((r) => r.chosen_by)).toEqual(["fans"]);

    // One organization per nomination, as the unique index rules.
    await expect(src.saveCause(e, { position: 3, organizationId: org.id, chosenBy: "dlogos" })).rejects.toThrow(/already/);

    await src.removeCause(e, rows[0].id);
    expect((await src.causes(e)).causes).toEqual([]);
  });

  it("tools announce what they would open", () => {
    const { src, announce } = make();
    const caps = src.tools(fixtureFor("podcast").entity);
    expect(caps.tools.length).toBeGreaterThan(0);
    caps.open(caps.tools[0].id);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Opens /));
  });
});
