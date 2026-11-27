// The injected dependency — one authorized request to the Airtable REST API, with the
// base id already baked into the base URL. Injected so the surface is unit-testable.
export interface AirtableDeps {
  request<T>(path: string, init: { method: string; body?: unknown }): Promise<T>;
}

export interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
  createdTime?: string;
}

export interface GetRecordInput {
  table: string;
  recordId: string;
}

export interface UpdateRecordInput {
  table: string;
  recordId: string;
  /** Partial set of fields to update; unlisted fields are left untouched (PATCH). */
  fields: Record<string, unknown>;
}

export interface FindRecordsInput {
  table: string;
  /** Airtable formula-language filter, e.g. `{Linear Project URL} = "https://…"`. */
  filterByFormula: string;
  maxRecords?: number;
}
