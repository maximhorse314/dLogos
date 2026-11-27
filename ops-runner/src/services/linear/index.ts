import type { IssueRelationType as SdkIssueRelationType } from "@linear/sdk";
import { log } from "../../log";
import type {
  LinearDeps,
  CreateProjectInput,
  CreatedProject,
  FetchedProject,
  CreateIssueInput,
  CreatedIssue,
  EnrichIssueInput,
  EnrichProjectInput,
  CreateIssueRelationInput,
  CreatedIssueRelation,
  CreateProjectResourceInput,
  CreatedProjectResource,
  CreateProjectMilestoneInput,
  CreatedProjectMilestone,
  FetchedMilestone,
} from "./types";

export { getLinearClient, isLinearConfigured } from "./client";
export type {
  LinearDeps,
  CreateProjectInput,
  CreatedProject,
  FetchedProject,
  CreateIssueInput,
  CreatedIssue,
  EnrichIssueInput,
  EnrichProjectInput,
  IssueRelationType,
  CreateIssueRelationInput,
  CreatedIssueRelation,
  CreateProjectResourceInput,
  CreatedProjectResource,
  CreateProjectMilestoneInput,
  CreatedProjectMilestone,
  FetchedMilestone,
} from "./types";

/**
 * Create a project. Generic on purpose — the caller supplies the name + team(s); the
 * "Simple Campaign Template" wiring is campaign logic that lives with the future job.
 */
export async function createProject(
  deps: LinearDeps,
  input: CreateProjectInput
): Promise<CreatedProject> {
  const payload = await deps.linear.createProject({
    name: input.name,
    teamIds: input.teamIds,
    description: input.description,
    content: input.content,
    leadId: input.leadId,
  });
  if (!payload.success) throw new Error("Linear createProject returned success=false");
  const project = await payload.project;
  if (!project) throw new Error("Linear createProject returned no project");
  log.info("linear project created", { id: project.id, name: project.name });
  return { id: project.id, name: project.name, url: project.url };
}

/** Patch an existing project's description/content/lead — e.g. re-rendering the
 *  overview once the campaign's Slack channel exists so its name/url can be filled in. */
export async function enrichProject(
  deps: LinearDeps,
  id: string,
  input: EnrichProjectInput
): Promise<CreatedProject> {
  const payload = await deps.linear.updateProject(id, {
    description: input.description,
    content: input.content,
    leadId: input.leadId,
  });
  if (!payload.success) throw new Error("Linear enrichProject returned success=false");
  const project = await payload.project;
  if (!project) throw new Error("Linear enrichProject returned no project");
  log.info("linear project enriched", { id: project.id, name: project.name });
  return { id: project.id, name: project.name, url: project.url };
}

/** Create an issue (e.g. the Seeding task, a Post-Launch review subtask). */
export async function createIssue(
  deps: LinearDeps,
  input: CreateIssueInput
): Promise<CreatedIssue> {
  const payload = await deps.linear.createIssue({
    title: input.title,
    teamId: input.teamId,
    projectId: input.projectId,
    description: input.description,
    assigneeId: input.assigneeId,
    stateId: input.stateId,
    parentId: input.parentId,
    labelIds: input.labelIds,
    priority: input.priority,
    dueDate: input.dueDate,
    projectMilestoneId: input.projectMilestoneId,
  });
  if (!payload.success) throw new Error("Linear createIssue returned success=false");
  const issue = await payload.issue;
  if (!issue) throw new Error("Linear createIssue returned no issue");
  log.info("linear issue created", { id: issue.id, identifier: issue.identifier });
  return { id: issue.id, identifier: issue.identifier, url: issue.url, title: issue.title };
}

/**
 * Enrich an existing issue — patch it with richer detail (description/links, labels,
 * assignee, state, priority). Thin wrapper over the SDK's updateIssue(id, input).
 */
export async function enrichIssue(
  deps: LinearDeps,
  id: string,
  input: EnrichIssueInput
): Promise<CreatedIssue> {
  const payload = await deps.linear.updateIssue(id, {
    description: input.description,
    labelIds: input.labelIds,
    assigneeId: input.assigneeId,
    stateId: input.stateId,
    priority: input.priority,
  });
  if (!payload.success) throw new Error("Linear enrichIssue returned success=false");
  const issue = await payload.issue;
  if (!issue) throw new Error("Linear enrichIssue returned no issue");
  log.info("linear issue enriched", { id: issue.id, identifier: issue.identifier });
  return { id: issue.id, identifier: issue.identifier, url: issue.url, title: issue.title };
}

/**
 * Relate two issues (e.g. one blocks another, or two are related-to each other). Linear
 * derives the inverse automatically (a "blocks" relation shows as "blocked by" on the
 * other issue) — one call per pair is enough.
 */
export async function createIssueRelation(
  deps: LinearDeps,
  input: CreateIssueRelationInput
): Promise<CreatedIssueRelation> {
  const payload = await deps.linear.createIssueRelation({
    issueId: input.issueId,
    relatedIssueId: input.relatedIssueId,
    // Our own string union mirrors the SDK's enum values 1:1 (kept decoupled so
    // callers/tests don't need to import the SDK enum) — cast at the boundary.
    type: input.type as SdkIssueRelationType,
  });
  if (!payload.success) throw new Error("Linear createIssueRelation returned success=false");
  const relation = await payload.issueRelation;
  if (!relation) throw new Error("Linear createIssueRelation returned no issueRelation");
  log.info("linear issue relation created", { id: relation.id, type: input.type });
  return { id: relation.id };
}

/** Create a project milestone (e.g. "Tier 1 - Lite Campaign"). Issues attach to it via
 *  createIssue's `projectMilestoneId`. */
export async function createProjectMilestone(
  deps: LinearDeps,
  input: CreateProjectMilestoneInput
): Promise<CreatedProjectMilestone> {
  const payload = await deps.linear.createProjectMilestone({
    projectId: input.projectId,
    name: input.name,
    description: input.description,
    targetDate: input.targetDate,
  });
  if (!payload.success) throw new Error("Linear createProjectMilestone returned success=false");
  const milestone = await payload.projectMilestone;
  if (!milestone) throw new Error("Linear createProjectMilestone returned no projectMilestone");
  log.info("linear project milestone created", { id: milestone.id, name: milestone.name });
  return { id: milestone.id, name: milestone.name };
}

/**
 * Fetch an EXISTING project (and its milestones) by id or URL slug — the SDK's
 * `project(id)` accepts either ("Returns a single project by its identifier or URL
 * slug", per the SDK's own doc comment; confirmed against @linear/sdk 88.0.0's type
 * declarations, since Linear's public docs don't spell this out). This is what makes
 * promotion possible from Airtable's stored "Linear Project URL" alone — no separate
 * "Linear Project ID" field needs to exist anywhere.
 */
export async function getProjectBySlugOrId(deps: LinearDeps, slugOrId: string): Promise<FetchedProject> {
  const project = await deps.linear.project(slugOrId);
  const milestoneConnection = await project.projectMilestones();
  return {
    id: project.id,
    name: project.name,
    url: project.url,
    content: project.content ?? null,
    milestones: milestoneConnection.nodes.map((m) => ({ id: m.id, name: m.name })),
  };
}

/**
 * Fetch a milestone by id — used by the Linear webhook handler to check whether a
 * completed issue's milestone is now FULLY done (`status === "done"`, Linear's own
 * computed field — no need to fetch and check every issue in it individually).
 */
export async function getProjectMilestoneById(deps: LinearDeps, milestoneId: string): Promise<FetchedMilestone> {
  const milestone = await deps.linear.projectMilestone(milestoneId);
  const project = await milestone.project;
  return {
    id: milestone.id,
    name: milestone.name,
    status: milestone.status,
    project: project ? { id: project.id, name: project.name, url: project.url } : null,
  };
}

/** Attach a link to a project's "Resources" section (e.g. the campaign's Drive folder). */
export async function createProjectResource(
  deps: LinearDeps,
  input: CreateProjectResourceInput
): Promise<CreatedProjectResource> {
  const payload = await deps.linear.createEntityExternalLink({
    projectId: input.projectId,
    url: input.url,
    label: input.label,
  });
  if (!payload.success) throw new Error("Linear createProjectResource returned success=false");
  const link = await payload.entityExternalLink;
  if (!link) throw new Error("Linear createProjectResource returned no entityExternalLink");
  log.info("linear project resource created", { projectId: input.projectId, url: input.url, label: input.label });
  return { id: link.id };
}
