import { log } from "../../log";
import type { AirtableDeps, AirtableRecord, GetRecordInput, UpdateRecordInput, FindRecordsInput } from "./types";

export { getAirtableClient, isAirtableConfigured } from "./client";
export type { AirtableDeps, AirtableRecord, GetRecordInput, UpdateRecordInput, FindRecordsInput } from "./types";

function recordPath(table: string, recordId: string): string {
  return `/${encodeURIComponent(table)}/${recordId}`;
}

/** Fetch a single record (e.g. the campaign row the button was clicked on). */
export async function getRecord(deps: AirtableDeps, input: GetRecordInput): Promise<AirtableRecord> {
  return deps.request<AirtableRecord>(recordPath(input.table, input.recordId), { method: "GET" });
}

/**
 * Look up records by an Airtable formula (e.g. the Linear webhook handler finding the
 * NOMINATIONS row for a completed campaign's project by its stored "Linear Project URL",
 * since the webhook payload carries no Airtable record id at all).
 */
export async function findRecords(deps: AirtableDeps, input: FindRecordsInput): Promise<AirtableRecord[]> {
  const params = new URLSearchParams({ filterByFormula: input.filterByFormula });
  if (input.maxRecords) params.set("maxRecords", String(input.maxRecords));
  const res = await deps.request<{ records: AirtableRecord[] }>(
    `/${encodeURIComponent(input.table)}?${params.toString()}`,
    { method: "GET" },
  );
  return res.records;
}

/**
 * Partially update a record (PATCH — unlisted fields are preserved). Used to write activation
 * results back onto the campaign row (status + the created Linear project URL).
 */
export async function updateRecord(deps: AirtableDeps, input: UpdateRecordInput): Promise<AirtableRecord> {
  const res = await deps.request<AirtableRecord>(recordPath(input.table, input.recordId), {
    method: "PATCH",
    body: { fields: input.fields },
  });
  log.info("airtable record updated", { table: input.table, recordId: input.recordId });
  return res;
}
