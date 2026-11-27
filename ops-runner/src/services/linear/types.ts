import type { LinearClient } from "@linear/sdk";

// Inject the SDK client (mirrors resend's ResendDeps { resend }) so the surface
// functions are unit-testable with a fake client.
export interface LinearDeps {
  linear: LinearClient;
}

export interface CreateProjectInput {
  name: string;
  teamIds: string[];
  /** Short subtitle shown under the project name — Linear caps this at 255 chars. */
  description?: string;
  /** The full project overview body, as markdown. Unlike `description`, unbounded. */
  content?: string;
  leadId?: string;
}

export interface CreatedProject {
  id: string;
  name: string;
  url: string;
}

export interface FetchedProject {
  id: string;
  name: string;
  url: string;
  content: string | null;
  milestones: CreatedProjectMilestone[];
}

export interface EnrichProjectInput {
  description?: string;
  content?: string;
  leadId?: string;
}

export interface CreateIssueInput {
  title: string;
  teamId: string;
  projectId?: string;
  description?: string;
  assigneeId?: string;
  stateId?: string;
  parentId?: string;
  labelIds?: string[];
  priority?: number;
  /** ISO date string (YYYY-MM-DD). */
  dueDate?: string;
  /** Attaches the issue to a project milestone (see createProjectMilestone). */
  projectMilestoneId?: string;
}

export interface CreateProjectMilestoneInput {
  projectId: string;
  name: string;
  description?: string;
  /** ISO date string (YYYY-MM-DD). */
  targetDate?: string;
}

export interface CreatedProjectMilestone {
  id: string;
  name: string;
}

export interface FetchedMilestone {
  id: string;
  name: string;
  /** Linear's own computed status ("done" | "next" | "overdue" | "unstarted") — "done"
   *  means every issue in the milestone is complete, no manual issue-by-issue check needed. */
  status: string;
  project: { id: string; name: string; url: string } | null;
}

export interface CreatedIssue {
  id: string;
  identifier: string;
  url: string;
  title: string;
}

// Linear's IssueRelationType. "blocks"/"related" are the two the campaign template uses
// (blocks implies the inverse "blocked by" on the other issue automatically).
export type IssueRelationType = "blocks" | "duplicate" | "related" | "similar";

export interface CreateIssueRelationInput {
  issueId: string;
  relatedIssueId: string;
  type: IssueRelationType;
}

export interface CreatedIssueRelation {
  id: string;
}

// Enrichment = patch an existing issue with richer detail (the campaign flow attaches
// context/links, labels, an assignee, moves it through states). A subset of Linear's
// IssueUpdateInput; extend as the job needs.
export interface EnrichIssueInput {
  description?: string;
  labelIds?: string[];
  assigneeId?: string;
  stateId?: string;
  priority?: number;
}

// A link in a project's "Resources" section (Linear's EntityExternalLink).
export interface CreateProjectResourceInput {
  projectId: string;
  url: string;
  label: string;
}

export interface CreatedProjectResource {
  id: string;
}
