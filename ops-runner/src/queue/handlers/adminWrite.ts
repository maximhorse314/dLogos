import type { JobOutcome } from "../defineBackgroundJob";
import { executeOperation, type WriteOpResult } from "../../services/writes/execute";
import type { WriteOp } from "../../services/writes/validate";

export interface AdminWritePayload {
  jobId: string;
  operations: WriteOp[];
}

export async function runAdminWriteWork(payload: AdminWritePayload): Promise<JobOutcome> {
  const results: WriteOpResult[] = [];
  for (const op of payload.operations) {
    results.push(await executeOperation(op));
  }
  const failedResults = results.filter((r) => r.error);
  if (failedResults.length === 0) return { result: { results } };
  // Surface the ACTUAL per-op failure(s) — table, action, and the DB error
  // message — not just a count. Without this the client only ever saw
  // "N operation(s) failed" with no way to know what or why. The full per-op
  // results still ride along in `result.results` for the client to render inline.
  const detail = failedResults
    .map((r) => `${r.table} ${r.action}: ${r.error}`)
    .join("; ");
  return {
    error: `${failedResults.length} operation(s) failed — ${detail}`,
    result: { results },
  };
}
