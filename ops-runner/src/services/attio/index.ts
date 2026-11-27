import { log } from "../../log";
import type {
  AttioDeps,
  CreateListInput,
  CreatedList,
  UpsertPersonInput,
  UpsertedPerson,
  UpsertCompanyInput,
  UpsertedCompany,
  AddToListInput,
  CreatedEntry,
  CreateAttributeInput,
  CreatedAttribute,
  CreateStatusInput,
  CreatedStatus,
  ListEntry,
} from "./types";

export { getAttioClient, isAttioConfigured } from "./client";
export type {
  AttioDeps,
  CreateListInput,
  CreatedList,
  UpsertPersonInput,
  UpsertedPerson,
  UpsertCompanyInput,
  UpsertedCompany,
  AddToListInput,
  CreatedEntry,
  CreateAttributeInput,
  CreatedAttribute,
  CreateStatusInput,
  CreatedStatus,
  ListEntry,
} from "./types";

/**
 * Coerce a name into an Attio api_slug: lowercase snake_case, only [a-z0-9_], collapsed and
 * trimmed. Attio requires api_slug to be snake case (and unique). Like Slack's channel-name
 * normalizer.
 */
export function toApiSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Create a list. api_slug is derived from the name when not supplied.
 *
 * workspace_access defaults to "full-access" — the dLogos workspace's Attio plan
 * rejects "read-and-write"/"read-only" with a 403 ("permissions features that are
 * not currently supported on your plan"), confirmed live 2026-07-29. Those two
 * values imply per-member access differentiation, a paid-plan feature; only
 * "full-access" (every workspace member has full access, no restriction) works
 * on this plan. Override via input.workspaceAccess if the plan is ever upgraded.
 */
export async function createList(deps: AttioDeps, input: CreateListInput): Promise<CreatedList> {
  const res = await deps.request<{ data: { id: { list_id: string }; api_slug: string; name: string } }>(
    "/v2/lists",
    {
      method: "POST",
      body: {
        data: {
          name: input.name,
          api_slug: input.apiSlug ?? toApiSlug(input.name),
          parent_object: input.parentObject ?? "people",
          workspace_access: input.workspaceAccess ?? "full-access",
          workspace_member_access: [],
        },
      },
    }
  );
  log.info("attio list created", { id: res.data.id.list_id, apiSlug: res.data.api_slug });
  return { id: res.data.id.list_id, apiSlug: res.data.api_slug, name: res.data.name };
}

/**
 * Look up a list by its api_slug (or id — Attio's GET accepts either in the same path
 * segment). Returns null on a 404 rather than throwing, so callers can find-or-create.
 */
export async function findList(deps: AttioDeps, slugOrId: string): Promise<CreatedList | null> {
  try {
    const res = await deps.request<{ data: { id: { list_id: string }; api_slug: string; name: string } }>(
      `/v2/lists/${slugOrId}`,
      { method: "GET" }
    );
    return { id: res.data.id.list_id, apiSlug: res.data.api_slug, name: res.data.name };
  } catch (err) {
    if (err instanceof Error && err.message.endsWith(": 404")) return null;
    throw err;
  }
}

/**
 * Find-or-create a list by its (derived or explicit) api_slug — idempotent, mirrors
 * the Google Drive service's ensureFolderPath. Re-running for the same name returns
 * the existing list instead of creating a duplicate.
 */
export async function ensureList(deps: AttioDeps, input: CreateListInput): Promise<CreatedList> {
  const apiSlug = input.apiSlug ?? toApiSlug(input.name);
  const existing = await findList(deps, apiSlug);
  return existing ?? (await createList(deps, { ...input, apiSlug }));
}

/**
 * Create a list-scoped entry attribute (e.g. "Stage" on a companies list). Attio
 * requires description/is_required/is_unique/is_multiselect/config on every
 * create call even when they're all defaults — confirmed live 2026-07-29 (a
 * request missing any of them 400s "Required"). config defaults to {}; only
 * "currency" attributes need a real value in it.
 */
export async function createAttribute(deps: AttioDeps, input: CreateAttributeInput): Promise<CreatedAttribute> {
  const res = await deps.request<{ data: { id: { attribute_id: string }; api_slug: string } }>(
    `/v2/lists/${input.listId}/attributes`,
    {
      method: "POST",
      body: {
        data: {
          title: input.title,
          api_slug: input.apiSlug ?? toApiSlug(input.title),
          type: input.type,
          description: "",
          is_required: false,
          is_unique: false,
          is_multiselect: false,
          config: input.config ?? {},
        },
      },
    }
  );
  log.info("attio list attribute created", { listId: input.listId, apiSlug: res.data.api_slug, type: input.type });
  return { attributeId: res.data.id.attribute_id, apiSlug: res.data.api_slug };
}

/**
 * Add one option value to a "status" (or "select") attribute — e.g. one pipeline
 * stage. Attio has no way to declare the full option set inline at attribute
 * creation; each option is its own call.
 */
export async function createStatus(deps: AttioDeps, input: CreateStatusInput): Promise<CreatedStatus> {
  const res = await deps.request<{ data: { id: { status_id: string } } }>(
    `/v2/lists/${input.listId}/attributes/${input.attributeSlug}/statuses`,
    { method: "POST", body: { data: { title: input.title } } }
  );
  log.info("attio status option created", { listId: input.listId, attributeSlug: input.attributeSlug, title: input.title });
  return { statusId: res.data.id.status_id };
}

/**
 * Splits a single full name into Attio's required first_name/last_name pair.
 * Attio's "personal-name" attribute requires BOTH keys present in the request
 * even when one is an empty string — confirmed live 2026-07-29 (sending only
 * full_name 400s "Required" on first_name/last_name; an explicit "" for either
 * is accepted fine). Splits on the first whitespace; a single-word name becomes
 * { firstName: name, lastName: "" }.
 */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const trimmed = fullName.trim();
  const spaceIndex = trimmed.indexOf(" ");
  if (spaceIndex === -1) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, spaceIndex), lastName: trimmed.slice(spaceIndex + 1) };
}

/**
 * Create-or-update a person by email (idempotent — the real "does this contact
 * already exist" check, done atomically by Attio's matching_attribute upsert
 * rather than a separate search). Attaches a name when any name field is
 * given, splitting fullName into first/last when the caller didn't supply them
 * separately (see splitFullName). Returns the person's record id for use with
 * addRecordToList / as another person's companyRecordId target.
 */
export async function upsertPerson(deps: AttioDeps, input: UpsertPersonInput): Promise<UpsertedPerson> {
  const values: Record<string, unknown> = {
    email_addresses: [{ email_address: input.email }],
  };
  if (input.firstName || input.lastName || input.fullName) {
    const fullName = input.fullName ?? [input.firstName, input.lastName].filter(Boolean).join(" ");
    const { firstName, lastName } =
      input.firstName || input.lastName
        ? { firstName: input.firstName ?? "", lastName: input.lastName ?? "" }
        : splitFullName(fullName);
    values.name = [{ first_name: firstName, last_name: lastName, full_name: fullName }];
  }
  if (input.description) values.description = input.description;
  if (input.jobTitle) values.job_title = input.jobTitle;
  if (input.companyRecordId) {
    values.company = [{ target_object: "companies", target_record_id: input.companyRecordId }];
  }
  const res = await deps.request<{ data: { id: { record_id: string } } }>(
    "/v2/objects/people/records?matching_attribute=email_addresses",
    { method: "PUT", body: { data: { values } } }
  );
  log.info("attio person upserted", { recordId: res.data.id.record_id });
  return { recordId: res.data.id.record_id };
}

/**
 * Create-or-update a company by domain (idempotent, same shape as upsertPerson
 * but keyed on Attio's "domains" attribute — the workspace-unique dedupe key
 * for companies, confirmed live 2026-07-29). Returns the company's record id
 * for use with addRecordToList / as a person's companyRecordId.
 */
export async function upsertCompany(deps: AttioDeps, input: UpsertCompanyInput): Promise<UpsertedCompany> {
  const values: Record<string, unknown> = {
    domains: [{ domain: input.domain }],
    name: input.name,
  };
  if (input.description) values.description = input.description;
  const res = await deps.request<{ data: { id: { record_id: string } } }>(
    "/v2/objects/companies/records?matching_attribute=domains",
    { method: "PUT", body: { data: { values } } }
  );
  log.info("attio company upserted", { recordId: res.data.id.record_id, domain: input.domain });
  return { recordId: res.data.id.record_id };
}

/** Add an existing record to a list as a new entry. Attio does NOT dedupe this
 *  itself — adding the same record twice creates two separate entries
 *  (confirmed live 2026-07-29) — check listEntries/isRecordInList first if
 *  that matters to the caller. */
export async function addRecordToList(deps: AttioDeps, input: AddToListInput): Promise<CreatedEntry> {
  const res = await deps.request<{ data: { id: { entry_id: string } } }>(
    `/v2/lists/${input.listId}/entries`,
    {
      method: "POST",
      body: {
        data: {
          parent_record_id: input.recordId,
          parent_object: input.parentObject ?? "people",
          entry_values: input.entryValues ?? {},
        },
      },
    }
  );
  log.info("attio list entry created", { entryId: res.data.id.entry_id, listId: input.listId });
  return { entryId: res.data.id.entry_id };
}

/**
 * Fetch every entry in a list. Attio's /entries/query has no filter for
 * parent_record_id (confirmed live 2026-07-29 — 400 "unknown_filter_attribute_slug"),
 * so membership checks page through everything and compare client-side.
 * Campaign lists here are small (a handful of catalysts per campaign), so this
 * is cheap; revisit (e.g. cap + cursor) if that assumption ever stops holding.
 */
export async function listEntries(deps: AttioDeps, listId: string, limit = 500): Promise<ListEntry[]> {
  const res = await deps.request<{ data: { id: { entry_id: string }; parent_record_id: string }[] }>(
    `/v2/lists/${listId}/entries/query`,
    { method: "POST", body: { limit } }
  );
  return res.data.map((e) => ({ entryId: e.id.entry_id, parentRecordId: e.parent_record_id }));
}

/** True when `recordId` already has an entry in `listId` — check before
 *  addRecordToList to avoid creating a duplicate entry for the same record. */
export async function isRecordInList(deps: AttioDeps, listId: string, recordId: string): Promise<boolean> {
  const entries = await listEntries(deps, listId);
  return entries.some((e) => e.parentRecordId === recordId);
}
