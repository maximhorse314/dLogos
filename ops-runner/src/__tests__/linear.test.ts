import { createProject, createIssue, enrichIssue, enrichProject, createIssueRelation, createProjectResource, createProjectMilestone, getProjectBySlugOrId, getProjectMilestoneById } from "../services/linear";
import type { LinearDeps } from "../services/linear/types";

type Calls = { method: string; args: unknown[] }[];

/** A fake LinearClient that records calls and returns canned mutation payloads. */
function fakeLinear(payloads: Record<string, unknown>) {
  const calls: Calls = [];
  const make = (method: string) => (...args: unknown[]) => {
    calls.push({ method, args });
    return Promise.resolve(payloads[method]);
  };
  const linear = {
    createProject: make("createProject"),
    updateProject: make("updateProject"),
    createIssue: make("createIssue"),
    updateIssue: make("updateIssue"),
    createIssueRelation: make("createIssueRelation"),
    createEntityExternalLink: make("createEntityExternalLink"),
    createProjectMilestone: make("createProjectMilestone"),
  };
  return { deps: { linear } as unknown as LinearDeps, calls };
}

describe("linear service surface", () => {
  it("createProject calls SDK createProject and maps the project", async () => {
    const { deps, calls } = fakeLinear({
      createProject: {
        success: true,
        project: Promise.resolve({ id: "p1", name: "Campaign X", url: "https://linear.app/p1" }),
      },
    });

    const out = await createProject(deps, {
      name: "Campaign X",
      teamIds: ["t1"],
      content: "Full overview body",
      leadId: "u1",
    });

    expect(calls[0].method).toBe("createProject");
    expect(calls[0].args[0]).toMatchObject({
      name: "Campaign X",
      teamIds: ["t1"],
      content: "Full overview body",
      leadId: "u1",
    });
    expect(out).toEqual({ id: "p1", name: "Campaign X", url: "https://linear.app/p1" });
  });

  it("createIssue calls SDK createIssue and maps the issue", async () => {
    const { deps, calls } = fakeLinear({
      createIssue: {
        success: true,
        issue: Promise.resolve({
          id: "i1",
          identifier: "CAM-1",
          url: "https://linear.app/i1",
          title: "Seed page",
        }),
      },
    });

    const out = await createIssue(deps, {
      title: "Seed page",
      teamId: "t1",
      projectId: "p1",
      dueDate: "2026-08-11",
      projectMilestoneId: "m1",
    });

    expect(calls[0].method).toBe("createIssue");
    expect(calls[0].args[0]).toMatchObject({
      title: "Seed page",
      teamId: "t1",
      projectId: "p1",
      dueDate: "2026-08-11",
      projectMilestoneId: "m1",
    });
    expect(out).toEqual({
      id: "i1",
      identifier: "CAM-1",
      url: "https://linear.app/i1",
      title: "Seed page",
    });
  });

  it("enrichIssue calls SDK updateIssue(id, input) and maps the issue", async () => {
    const { deps, calls } = fakeLinear({
      updateIssue: {
        success: true,
        issue: Promise.resolve({
          id: "i1",
          identifier: "CAM-1",
          url: "https://linear.app/i1",
          title: "Seed page",
        }),
      },
    });

    const out = await enrichIssue(deps, "i1", {
      description: "Links: nomination page, Drive, Airtable",
      labelIds: ["l1"],
      priority: 2,
    });

    expect(calls[0].method).toBe("updateIssue");
    expect(calls[0].args[0]).toBe("i1");
    expect(calls[0].args[1]).toMatchObject({
      description: "Links: nomination page, Drive, Airtable",
      labelIds: ["l1"],
      priority: 2,
    });
    expect(out.identifier).toBe("CAM-1");
  });

  it("enrichProject calls SDK updateProject(id, input) and maps the project", async () => {
    const { deps, calls } = fakeLinear({
      updateProject: {
        success: true,
        project: Promise.resolve({ id: "p1", name: "Campaign X", url: "https://linear.app/p1" }),
      },
    });

    const out = await enrichProject(deps, "p1", { content: "Updated overview with Slack channel info" });

    expect(calls[0].method).toBe("updateProject");
    expect(calls[0].args[0]).toBe("p1");
    expect(calls[0].args[1]).toMatchObject({ content: "Updated overview with Slack channel info" });
    expect(out).toEqual({ id: "p1", name: "Campaign X", url: "https://linear.app/p1" });
  });

  it("enrichProject throws when the payload carries no project", async () => {
    const { deps } = fakeLinear({ updateProject: { success: true, project: undefined } });
    await expect(enrichProject(deps, "p1", { content: "x" })).rejects.toThrow(/no project/);
  });

  it("throws when a mutation reports success=false", async () => {
    const { deps } = fakeLinear({ createIssue: { success: false, issue: undefined } });
    await expect(createIssue(deps, { title: "x", teamId: "t1" })).rejects.toThrow(/success=false/);
  });

  it("throws when the payload carries no entity", async () => {
    const { deps } = fakeLinear({ createProject: { success: true, project: undefined } });
    await expect(createProject(deps, { name: "x", teamIds: ["t1"] })).rejects.toThrow(/no project/);
  });

  it("createIssueRelation calls SDK createIssueRelation and maps the relation", async () => {
    const { deps, calls } = fakeLinear({
      createIssueRelation: {
        success: true,
        issueRelation: Promise.resolve({ id: "r1" }),
      },
    });

    const out = await createIssueRelation(deps, {
      issueId: "i1",
      relatedIssueId: "i2",
      type: "blocks",
    });

    expect(calls[0].method).toBe("createIssueRelation");
    expect(calls[0].args[0]).toMatchObject({ issueId: "i1", relatedIssueId: "i2", type: "blocks" });
    expect(out).toEqual({ id: "r1" });
  });

  it("createIssueRelation throws when the payload carries no relation", async () => {
    const { deps } = fakeLinear({ createIssueRelation: { success: true, issueRelation: undefined } });
    await expect(
      createIssueRelation(deps, { issueId: "i1", relatedIssueId: "i2", type: "related" })
    ).rejects.toThrow(/no issueRelation/);
  });

  it("createProjectResource calls SDK createEntityExternalLink and maps the id", async () => {
    const { deps, calls } = fakeLinear({
      createEntityExternalLink: {
        success: true,
        entityExternalLink: Promise.resolve({ id: "link1" }),
      },
    });

    const out = await createProjectResource(deps, {
      projectId: "p1",
      url: "https://drive.google.com/drive/folders/abc",
      label: "Campaign Drive Folder",
    });

    expect(calls[0].method).toBe("createEntityExternalLink");
    expect(calls[0].args[0]).toEqual({
      projectId: "p1",
      url: "https://drive.google.com/drive/folders/abc",
      label: "Campaign Drive Folder",
    });
    expect(out).toEqual({ id: "link1" });
  });

  it("createProjectResource throws when the payload carries no link", async () => {
    const { deps } = fakeLinear({ createEntityExternalLink: { success: true, entityExternalLink: undefined } });
    await expect(
      createProjectResource(deps, { projectId: "p1", url: "https://example.com", label: "x" })
    ).rejects.toThrow(/no entityExternalLink/);
  });

  it("createProjectMilestone calls SDK createProjectMilestone and maps the milestone", async () => {
    const { deps, calls } = fakeLinear({
      createProjectMilestone: {
        success: true,
        projectMilestone: Promise.resolve({ id: "m1", name: "Tier 1 - Lite Campaign" }),
      },
    });

    const out = await createProjectMilestone(deps, {
      projectId: "p1",
      name: "Tier 1 - Lite Campaign",
      description: "Active from L0.",
      targetDate: "2026-08-11",
    });

    expect(calls[0].method).toBe("createProjectMilestone");
    expect(calls[0].args[0]).toEqual({
      projectId: "p1",
      name: "Tier 1 - Lite Campaign",
      description: "Active from L0.",
      targetDate: "2026-08-11",
    });
    expect(out).toEqual({ id: "m1", name: "Tier 1 - Lite Campaign" });
  });

  it("createProjectMilestone throws when the payload carries no milestone", async () => {
    const { deps } = fakeLinear({ createProjectMilestone: { success: true, projectMilestone: undefined } });
    await expect(
      createProjectMilestone(deps, { projectId: "p1", name: "x" })
    ).rejects.toThrow(/no projectMilestone/);
  });

  it("getProjectBySlugOrId fetches an existing project (by slug or id) and its milestones", async () => {
    const projectMilestones = jest.fn(async () => ({
      nodes: [
        { id: "m1", name: "Tier 1 - Lite Campaign" },
        { id: "m2", name: "Tier 2 - Simple Campaign" },
      ],
    }));
    const project = jest.fn(async () => ({
      id: "proj1",
      name: "LITE CAMPAIGN: Ada Lovelace x The Analytical Show",
      url: "https://linear.app/dlogos/project/lite-campaign-ada-abc123",
      content: "## Why this campaign\n\n...",
      projectMilestones,
    }));
    const deps = { linear: { project } } as unknown as LinearDeps;

    const out = await getProjectBySlugOrId(deps, "lite-campaign-ada-abc123");

    expect(project).toHaveBeenCalledWith("lite-campaign-ada-abc123");
    expect(projectMilestones).toHaveBeenCalled();
    expect(out).toEqual({
      id: "proj1",
      name: "LITE CAMPAIGN: Ada Lovelace x The Analytical Show",
      url: "https://linear.app/dlogos/project/lite-campaign-ada-abc123",
      content: "## Why this campaign\n\n...",
      milestones: [
        { id: "m1", name: "Tier 1 - Lite Campaign" },
        { id: "m2", name: "Tier 2 - Simple Campaign" },
      ],
    });
  });

  it("getProjectBySlugOrId defaults content to null when the project has none", async () => {
    const project = jest.fn(async () => ({
      id: "proj1",
      name: "x",
      url: "https://linear.app/x",
      content: undefined,
      projectMilestones: jest.fn(async () => ({ nodes: [] })),
    }));
    const deps = { linear: { project } } as unknown as LinearDeps;

    const out = await getProjectBySlugOrId(deps, "proj1");
    expect(out.content).toBeNull();
  });

  it("getProjectMilestoneById fetches a milestone by id, including its parent project", async () => {
    const milestone = jest.fn(async () => ({
      id: "m1",
      name: "Tier 1 - Lite Campaign",
      status: "done",
      project: Promise.resolve({ id: "proj1", name: "LITE CAMPAIGN: X", url: "https://linear.app/dlogos/project/x-abc" }),
    }));
    const deps = { linear: { projectMilestone: milestone } } as unknown as LinearDeps;

    const out = await getProjectMilestoneById(deps, "m1");

    expect(milestone).toHaveBeenCalledWith("m1");
    expect(out).toEqual({
      id: "m1",
      name: "Tier 1 - Lite Campaign",
      status: "done",
      project: { id: "proj1", name: "LITE CAMPAIGN: X", url: "https://linear.app/dlogos/project/x-abc" },
    });
  });

  it("getProjectMilestoneById returns project: null when the milestone has no parent project", async () => {
    const milestone = jest.fn(async () => ({
      id: "m1",
      name: "Tier 1 - Lite Campaign",
      status: "unstarted",
      project: Promise.resolve(undefined),
    }));
    const deps = { linear: { projectMilestone: milestone } } as unknown as LinearDeps;

    const out = await getProjectMilestoneById(deps, "m1");
    expect(out.project).toBeNull();
  });
});

describe("getLinearClient", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("throws when unconfigured", () => {
    process.env = { ...OLD_ENV };
    delete process.env.LINEAR_API_KEY;
    jest.resetModules();
    const { getLinearClient } = require("../services/linear");
    expect(() => getLinearClient()).toThrow(/Linear not configured/);
  });

  it("builds a LinearClient when LINEAR_API_KEY is set", () => {
    process.env = { ...OLD_ENV, LINEAR_API_KEY: "lin_api_xxx" };
    jest.resetModules();
    const { getLinearClient, isLinearConfigured } = require("../services/linear");
    expect(isLinearConfigured()).toBe(true);
    const deps = getLinearClient();
    expect(typeof deps.linear.createIssue).toBe("function");
  });
});
