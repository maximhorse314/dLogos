import {
  createProject,
  createIssue,
  createIssueRelation,
  createProjectMilestone,
  createProjectResource,
  getProjectBySlugOrId,
} from "../../services/linear";
import type {
  LinearDeps,
  CreatedIssue,
  CreatedProject,
  CreatedProjectMilestone,
  FetchedProject,
} from "../../services/linear";
import { log } from "../../log";
import { substitutePlaceholders } from "../substitutePlaceholders";
import type { CampaignVars } from "../types";
import type { CampaignLiteOverview } from "@/schemas/seeding";
import { TIERS, DEFAULT_STATE_ID, DEFAULT_LEAD_ID, type TierDefinition } from "./tiers";
import { GROWTH_TEAM_ID } from "./ids";
import { buildLiteOverviewContent } from "./template";

export { buildLiteOverviewContent, prependSlackConnectBanner } from "./template";
export { generateLiteOverviewContent } from "./generateOverview";

export interface BuiltLinearCampaign {
  project: CreatedProject;
  milestones: { lite: CreatedProjectMilestone; simple: CreatedProjectMilestone };
  issues: Record<string, CreatedIssue>;
}

function addDays(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function createTierIssues(
  deps: LinearDeps,
  tier: TierDefinition,
  projectId: string,
  milestoneId: string,
  startDate: Date,
  vars: CampaignVars
): Promise<Record<string, CreatedIssue>> {
  const issues: Record<string, CreatedIssue> = {};
  for (const template of tier.issues) {
    issues[template.key] = await createIssue(deps, {
      title: substitutePlaceholders(template.title, vars),
      teamId: GROWTH_TEAM_ID,
      projectId,
      projectMilestoneId: milestoneId,
      description: substitutePlaceholders(template.description, vars),
      assigneeId: template.assigneeId,
      stateId: DEFAULT_STATE_ID,
      labelIds: template.labelIds,
      priority: template.priority,
      dueDate: addDays(startDate, template.dueOffsetDays),
    });
  }
  for (const relation of tier.relations) {
    await createIssueRelation(deps, {
      issueId: issues[relation.from].id,
      relatedIssueId: issues[relation.to].id,
      type: relation.type,
    });
  }
  return issues;
}

/**
 * Every campaign starts Lite (no "simple-from-start" path — promotion is the only way
 * to reach Simple). Creates ONE project with BOTH milestones, but only the Lite
 * milestone's issues — the Simple milestone stays empty until a future promotion step
 * (not built yet) adds its issues. Also attaches the campaign's own dLogos pages
 * (nomination/podcast/guest) as project resources; Google Drive is attached separately
 * by the caller once its own builder resolves (campaignActivate.ts), since it depends on
 * a different integration's result.
 *
 * `overview` is the AI-generated content from generateLiteOverviewContent (or null/
 * undefined) — this function is otherwise pure Linear-API orchestration with no DB/LLM
 * calls of its own, so it stays trivially testable with just a fake Linear client.
 */
export async function buildLinearCampaignFromTemplate(
  deps: LinearDeps,
  vars: CampaignVars,
  overview?: CampaignLiteOverview | null,
): Promise<BuiltLinearCampaign> {
  const startDate = new Date();

  const project = await createProject(deps, {
    name: `LITE CAMPAIGN: ${vars.campaignName}`,
    teamIds: [GROWTH_TEAM_ID],
    // Linear caps `description` at 255 chars (it's the subtitle under the project
    // name) — the full templated overview is markdown `content`, which is unbounded.
    description: `${vars.campaignName} — campaign details in the project overview.`,
    content: buildLiteOverviewContent(vars, { overview: overview ?? null, startDate }),
    leadId: DEFAULT_LEAD_ID,
  });

  const liteTier = TIERS.lite;
  const simpleTier = TIERS.simple;

  const [liteMilestone, simpleMilestone] = await Promise.all([
    createProjectMilestone(deps, {
      projectId: project.id,
      name: liteTier.milestoneName,
      description: liteTier.milestoneDescription,
      targetDate: addDays(startDate, Math.max(...liteTier.issues.map((i) => i.dueOffsetDays))),
    }),
    createProjectMilestone(deps, {
      projectId: project.id,
      name: simpleTier.milestoneName,
      description: simpleTier.milestoneDescription,
    }),
  ]);

  const issues = await createTierIssues(deps, liteTier, project.id, liteMilestone.id, startDate, vars);

  for (const [label, url] of [
    ["Nomination Page", vars.nominationPageUrl],
    ["Podcast Page", vars.podcastPageUrl],
    ["Guest Page", vars.guestPageUrl],
  ] as const) {
    if (!url) continue;
    await createProjectResource(deps, { projectId: project.id, url, label });
  }

  log.info("linear lite campaign built from template", {
    projectId: project.id,
    projectUrl: project.url,
    liteMilestoneId: liteMilestone.id,
    simpleMilestoneId: simpleMilestone.id,
    issueCount: Object.keys(issues).length,
    relationCount: liteTier.relations.length,
  });

  return { project, milestones: { lite: liteMilestone, simple: simpleMilestone }, issues };
}

/** The trailing path segment of a Linear project URL — Linear's own `slugId`, which
 *  `client.project(id)` accepts interchangeably with the real UUID. Query strings (none
 *  expected on a project URL, but stripped defensively) and a trailing slash are ignored. */
function extractProjectSlug(url: string): string {
  const clean = url.split("?")[0].replace(/\/+$/, "");
  return clean.slice(clean.lastIndexOf("/") + 1);
}

export interface PromotedLinearCampaign {
  project: FetchedProject;
  simpleMilestone: CreatedProjectMilestone;
  issues: Record<string, CreatedIssue>;
}

/**
 * Promote an existing Lite campaign to Simple: looks up the SAME project by its stored
 * Airtable "Linear Project URL" (no separate "Linear Project ID" field needed — see
 * getProjectBySlugOrId), finds its already-existing "Tier 2 - Simple Campaign" milestone
 * (created empty back at Lite time by buildLinearCampaignFromTemplate), and creates that
 * tier's issues + relations under it. Never creates a second project.
 */
export async function promoteLinearCampaignToSimple(
  deps: LinearDeps,
  projectUrl: string,
  vars: CampaignVars,
): Promise<PromotedLinearCampaign> {
  const project = await getProjectBySlugOrId(deps, extractProjectSlug(projectUrl));
  const simpleTier = TIERS.simple;
  const simpleMilestone = project.milestones.find((m) => m.name === simpleTier.milestoneName);
  if (!simpleMilestone) {
    throw new Error(
      `promoteLinearCampaignToSimple: project ${project.id} has no "${simpleTier.milestoneName}" milestone`,
    );
  }

  const issues = await createTierIssues(deps, simpleTier, project.id, simpleMilestone.id, new Date(), vars);

  log.info("linear campaign promoted to simple tier", {
    projectId: project.id,
    simpleMilestoneId: simpleMilestone.id,
    issueCount: Object.keys(issues).length,
  });

  return { project, simpleMilestone, issues };
}
