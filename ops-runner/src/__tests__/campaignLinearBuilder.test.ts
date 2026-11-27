import { buildLinearCampaignFromTemplate, promoteLinearCampaignToSimple } from "../campaigns/linear";
import type { LinearDeps } from "../services/linear/types";
import { TIERS } from "../campaigns/linear/tiers";
import { GROWTH_TEAM_ID, GROWTH_USER_IDS } from "../campaigns/linear/ids";
import type { CampaignVars } from "../campaigns/types";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
  nominationPageUrl: "https://dlogos.xyz/podcasts/analytical-show/guests/ada-lovelace",
  podcastPageUrl: "https://dlogos.xyz/podcasts/analytical-show",
  guestPageUrl: "https://dlogos.xyz/ada-lovelace",
};

/** A fake LinearClient recording every mutation call, mirroring linear.test.ts's fakeLinear.
 *  `existingProject`, when given, backs the `project(id)` lookup promoteLinearCampaignToSimple
 *  uses to find an already-created project's milestones. */
function fakeLinear(existingProject?: { id: string; milestones: { id: string; name: string }[]; content?: string | null }) {
  const calls: { method: string; args: unknown[] }[] = [];
  let issueSeq = 0;
  let relationSeq = 0;
  let milestoneSeq = 0;
  const linear = {
    project: (...args: unknown[]) => {
      calls.push({ method: "project", args });
      if (!existingProject) throw new Error("fakeLinear: no existingProject configured");
      return Promise.resolve({
        id: existingProject.id,
        name: "LITE CAMPAIGN: X",
        url: `https://linear.app/dlogos/project/x-${existingProject.id}`,
        content: existingProject.content ?? null,
        projectMilestones: () => Promise.resolve({ nodes: existingProject.milestones }),
      });
    },
    createProject: (...args: unknown[]) => {
      calls.push({ method: "createProject", args });
      return Promise.resolve({
        success: true,
        project: Promise.resolve({ id: "proj1", name: "LITE CAMPAIGN: X", url: "https://linear.app/proj1" }),
      });
    },
    createProjectMilestone: (...args: unknown[]) => {
      calls.push({ method: "createProjectMilestone", args });
      milestoneSeq += 1;
      const id = `milestone${milestoneSeq}`;
      const name = (args[0] as { name: string }).name;
      return Promise.resolve({ success: true, projectMilestone: Promise.resolve({ id, name }) });
    },
    createIssue: (...args: unknown[]) => {
      calls.push({ method: "createIssue", args });
      issueSeq += 1;
      const id = `issue${issueSeq}`;
      return Promise.resolve({
        success: true,
        issue: Promise.resolve({ id, identifier: `GRO-${issueSeq}`, url: `https://linear.app/${id}`, title: "x" }),
      });
    },
    createIssueRelation: (...args: unknown[]) => {
      calls.push({ method: "createIssueRelation", args });
      relationSeq += 1;
      return Promise.resolve({ success: true, issueRelation: Promise.resolve({ id: `rel${relationSeq}` }) });
    },
    createEntityExternalLink: (...args: unknown[]) => {
      calls.push({ method: "createEntityExternalLink", args });
      return Promise.resolve({ success: true, entityExternalLink: Promise.resolve({ id: "link1" }) });
    },
  };
  return { deps: { linear } as unknown as LinearDeps, calls };
}

describe("buildLinearCampaignFromTemplate", () => {
  it("creates one project named LITE CAMPAIGN, both milestones, but only the Lite milestone's issues", async () => {
    const { deps, calls } = fakeLinear();

    const out = await buildLinearCampaignFromTemplate(deps, VARS);

    const projectCalls = calls.filter((c) => c.method === "createProject");
    expect(projectCalls).toHaveLength(1);
    expect(projectCalls[0].args[0]).toMatchObject({
      name: "LITE CAMPAIGN: Ada Lovelace x The Analytical Show",
      teamIds: [GROWTH_TEAM_ID],
      leadId: GROWTH_USER_IDS.pruthvi,
    });

    const milestoneCalls = calls.filter((c) => c.method === "createProjectMilestone");
    expect(milestoneCalls).toHaveLength(2);
    const milestoneNames = milestoneCalls.map((c) => (c.args[0] as { name: string }).name);
    expect(milestoneNames).toEqual(
      expect.arrayContaining(["Tier 1 - Lite Campaign", "Tier 2 - Simple Campaign"]),
    );
    // Only the Lite milestone gets a targetDate (Simple's is set at promotion, once S0 is known).
    const simpleMilestoneCall = milestoneCalls.find((c) => (c.args[0] as { name: string }).name === "Tier 2 - Simple Campaign");
    expect((simpleMilestoneCall!.args[0] as { targetDate?: string }).targetDate).toBeUndefined();

    const issueCalls = calls.filter((c) => c.method === "createIssue");
    expect(issueCalls).toHaveLength(TIERS.lite.issues.length);
    for (const call of issueCalls) {
      const input = call.args[0] as { teamId: string; projectId: string; projectMilestoneId: string; title: string; dueDate: string };
      expect(input.teamId).toBe(GROWTH_TEAM_ID);
      expect(input.projectId).toBe("proj1");
      expect(input.projectMilestoneId).toMatch(/^milestone/);
      expect(input.title).toContain("Ada Lovelace");
      expect(input.title).not.toContain("[Guest Name]");
      expect(input.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    // No issue is created against the Simple milestone in this pass.
    expect(Object.keys(out.issues)).toEqual(TIERS.lite.issues.map((t) => t.key));

    const relationCalls = calls.filter((c) => c.method === "createIssueRelation");
    expect(relationCalls).toHaveLength(TIERS.lite.relations.length);

    expect(out.project.id).toBe("proj1");
    expect(out.milestones.lite.name).toBe("Tier 1 - Lite Campaign");
    expect(out.milestones.simple.name).toBe("Tier 2 - Simple Campaign");
  });

  it("attaches the nomination/podcast/guest pages as project resources when known", async () => {
    const { deps, calls } = fakeLinear();
    await buildLinearCampaignFromTemplate(deps, VARS);

    const resourceCalls = calls.filter((c) => c.method === "createEntityExternalLink");
    expect(resourceCalls).toHaveLength(3);
    const urls = resourceCalls.map((c) => (c.args[0] as { url: string }).url);
    expect(urls).toEqual(
      expect.arrayContaining([VARS.nominationPageUrl, VARS.podcastPageUrl, VARS.guestPageUrl]),
    );
  });

  it("skips a page resource whose url isn't known yet", async () => {
    const { deps, calls } = fakeLinear();
    await buildLinearCampaignFromTemplate(deps, { ...VARS, guestPageUrl: undefined });

    const resourceCalls = calls.filter((c) => c.method === "createEntityExternalLink");
    expect(resourceCalls).toHaveLength(2);
  });

  it("wires the Lite tier's blocks/related relations using the created issue ids, not template keys", async () => {
    const { deps, calls } = fakeLinear();
    const out = await buildLinearCampaignFromTemplate(deps, VARS);

    const relationCalls = calls.filter((c) => c.method === "createIssueRelation");
    const directionBlocksInvitation = relationCalls.find((c) => {
      const input = c.args[0] as { issueId: string; relatedIssueId: string; type: string };
      return (
        input.issueId === out.issues.campaignDirectionGuardrails.id &&
        input.relatedIssueId === out.issues.publicInvitationPost.id &&
        input.type === "blocks"
      );
    });
    expect(directionBlocksInvitation).toBeDefined();
  });
});

describe("promoteLinearCampaignToSimple", () => {
  const PROJECT_URL = "https://linear.app/dlogos/project/lite-campaign-ada-abc123";

  it("looks up the existing project by its URL slug and creates the Simple tier's issues under its existing milestone", async () => {
    const { deps, calls } = fakeLinear({
      id: "proj1",
      milestones: [
        { id: "milestoneLite", name: "Tier 1 - Lite Campaign" },
        { id: "milestoneSimple", name: "Tier 2 - Simple Campaign" },
      ],
    });

    const out = await promoteLinearCampaignToSimple(deps, PROJECT_URL, VARS);

    const projectCall = calls.find((c) => c.method === "project");
    expect(projectCall!.args[0]).toBe("lite-campaign-ada-abc123");

    // No second project or milestone created — promotion attaches to what already exists.
    expect(calls.some((c) => c.method === "createProject")).toBe(false);
    expect(calls.some((c) => c.method === "createProjectMilestone")).toBe(false);

    const issueCalls = calls.filter((c) => c.method === "createIssue");
    expect(issueCalls).toHaveLength(TIERS.simple.issues.length);
    for (const call of issueCalls) {
      const input = call.args[0] as { projectId: string; projectMilestoneId: string; assigneeId: string };
      expect(input.projectId).toBe("proj1");
      expect(input.projectMilestoneId).toBe("milestoneSimple");
      expect(input.assigneeId).toBe(GROWTH_USER_IDS.pruthvi);
    }

    expect(Object.keys(out.issues)).toEqual(TIERS.simple.issues.map((t) => t.key));
    expect(out.simpleMilestone.id).toBe("milestoneSimple");
    expect(out.project.id).toBe("proj1");
  });

  it("throws when the project has no Simple milestone (should never happen — Lite creation always makes both)", async () => {
    const { deps } = fakeLinear({
      id: "proj1",
      milestones: [{ id: "milestoneLite", name: "Tier 1 - Lite Campaign" }],
    });

    await expect(promoteLinearCampaignToSimple(deps, PROJECT_URL, VARS)).rejects.toThrow(
      /no "Tier 2 - Simple Campaign" milestone/,
    );
  });

  it("resolves the project by the URL slug even with a trailing slash", async () => {
    const { deps, calls } = fakeLinear({
      id: "proj1",
      milestones: [{ id: "milestoneSimple", name: "Tier 2 - Simple Campaign" }],
    });

    await promoteLinearCampaignToSimple(deps, `${PROJECT_URL}/`, VARS);

    const projectCall = calls.find((c) => c.method === "project");
    expect(projectCall!.args[0]).toBe("lite-campaign-ada-abc123");
  });
});
