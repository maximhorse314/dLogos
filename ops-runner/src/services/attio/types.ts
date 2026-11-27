// The injected dependency — one authorized request to the Attio REST API. Injected
// (not imported) so the surface functions are unit-testable with a fake, like PosthogDeps.
export interface AttioDeps {
  request<T>(path: string, init: { method: string; body?: unknown }): Promise<T>;
}

export interface CreateListInput {
  name: string;
  /** snake_case unique slug; derived from name via toApiSlug when omitted. */
  apiSlug?: string;
  /** Object type allowed in the list. Default "people". */
  parentObject?: string;
  /** Default "read-and-write"; null makes it a private list. */
  workspaceAccess?: "full-access" | "read-and-write" | "read-only" | null;
}

export interface CreatedList {
  id: string;
  apiSlug: string;
  name: string;
}

export interface UpsertPersonInput {
  email: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  /** Attio's "Description" text field. */
  description?: string;
  /** Attio's "Job title" text field. */
  jobTitle?: string;
  /** Links this person to an existing company record via the record-reference
   *  "company" attribute — resolve the company id with upsertCompany first. */
  companyRecordId?: string;
}

export interface UpsertedPerson {
  recordId: string;
}

export interface UpsertCompanyInput {
  /** The dedupe key — Attio's "domains" attribute is unique per workspace,
   *  same role email_addresses plays for people. */
  domain: string;
  name: string;
  description?: string;
}

export interface UpsertedCompany {
  recordId: string;
}

export interface ListEntry {
  entryId: string;
  parentRecordId: string;
}

export interface AddToListInput {
  listId: string;
  recordId: string;
  /** Object type of the record being added. Default "people". */
  parentObject?: string;
  entryValues?: Record<string, unknown>;
}

export interface CreatedEntry {
  entryId: string;
}

/** A list-scoped entry attribute (e.g. "Stage" on a companies list, "Status" on
 *  a people list) — distinct from an object-level attribute (person/company). */
export interface CreateAttributeInput {
  listId: string;
  title: string;
  /** snake_case unique slug (per list); derived from title via toApiSlug when omitted. */
  apiSlug?: string;
  type: "status" | "currency" | "date" | "rating" | "actor-reference" | "select" | "text" | "record-reference";
  /** Type-specific config — required by Attio's API even when empty ({}).
   *  Only "currency" needs a real value: { currency: { default_currency_code, display_type } }. */
  config?: Record<string, unknown>;
}

export interface CreatedAttribute {
  attributeId: string;
  apiSlug: string;
}

/** A single option value on a "status" (or "select") attribute — e.g. one
 *  pipeline stage. Attio attribute types have no way to declare their full
 *  option set inline at creation; each option is a separate call. */
export interface CreateStatusInput {
  listId: string;
  /** The status/select attribute's api_slug (from createAttribute). */
  attributeSlug: string;
  title: string;
}

export interface CreatedStatus {
  statusId: string;
}
