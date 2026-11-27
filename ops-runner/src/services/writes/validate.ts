import { getTablePolicy, type WriteAction } from "./policy";

export type WriteOp =
  | { table: string; action: "insert"; rows: Record<string, unknown>[] }
  | { table: string; action: "upsert"; rows: Record<string, unknown>[]; onConflict?: string; ignoreDuplicates?: boolean }
  | { table: string; action: "update"; values: Record<string, unknown>; match: Record<string, unknown> }
  // Shallow JSONB merge of a patch into a column (currently podcasts.page_config),
  // executed atomically at the DB so independent section saves never clobber the
  // single column. Validated against the policy's `mergeSchema`.
  | { table: string; action: "merge"; patch: Record<string, unknown>; match: Record<string, unknown> }
  | { table: string; action: "delete"; match: Record<string, unknown> };

export interface ValidationIssue {
  index: number;
  error: string;
}

export type ValidateResult =
  | { ok: true; operations: WriteOp[] }
  | { ok: false; issues: ValidationIssue[] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function validateOperations(operations: unknown): ValidateResult {
  if (!Array.isArray(operations)) {
    return { ok: false, issues: [{ index: -1, error: "operations must be an array" }] };
  }
  const issues: ValidationIssue[] = [];

  operations.forEach((raw, index) => {
    const add = (error: string) => issues.push({ index, error });
    if (!isObject(raw)) return add("operation must be an object");
    const table = raw.table as string;
    const action = raw.action as WriteAction;
    const policy = getTablePolicy(table);
    if (!policy) return add(`unknown or disallowed table: ${String(table)}`);
    if (!policy.actions.includes(action)) return add(`action not allowed for ${table}: ${String(action)}`);

    if (action === "insert" || action === "upsert") {
      const rows = raw.rows;
      if (!Array.isArray(rows) || rows.length === 0) return add("rows must be a non-empty array");
      if (raw.ignoreDuplicates !== undefined && typeof raw.ignoreDuplicates !== "boolean") {
        return add("ignoreDuplicates must be a boolean");
      }
      rows.forEach((row, ri) => {
        const parsed = policy.insertSchema.safeParse(row);
        if (!parsed.success) {
          add(`row[${ri}] invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        }
      });
    } else if (action === "update") {
      const values = raw.values;
      const match = raw.match;
      if (!isObject(values)) return add("values must be an object");
      const parsed = policy.updateSchema.safeParse(values);
      if (!parsed.success) {
        add(`values invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      }
      if (policy.updatableColumns) {
        const bad = Object.keys(values).filter((k) => !policy.updatableColumns!.includes(k));
        if (bad.length) add(`non-updatable column(s): ${bad.join(", ")}`);
      }
      if (!isObject(match) || Object.keys(match).length === 0) return add("match must be a non-empty object");
      const badMatch = Object.keys(match).filter((k) => !policy.matchableColumns.includes(k));
      if (badMatch.length) add(`illegal match column(s): ${badMatch.join(", ")}`);
    } else if (action === "merge") {
      const patch = raw.patch;
      const match = raw.match;
      if (!policy.mergeSchema) return add(`merge not supported for ${table}`);
      if (!isObject(patch)) return add("patch must be an object");
      const parsed = policy.mergeSchema.safeParse(patch);
      if (!parsed.success) {
        add(`patch invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      }
      if (!isObject(match) || Object.keys(match).length === 0) return add("match must be a non-empty object");
      const badMatch = Object.keys(match).filter((k) => !policy.matchableColumns.includes(k));
      if (badMatch.length) add(`illegal match column(s): ${badMatch.join(", ")}`);
    } else if (action === "delete") {
      const match = raw.match;
      if (!isObject(match) || Object.keys(match).length === 0) return add("match must be a non-empty object");
      const badMatch = Object.keys(match).filter((k) => !policy.matchableColumns.includes(k));
      if (badMatch.length) add(`illegal match column(s): ${badMatch.join(", ")}`);
    }
  });

  return issues.length ? { ok: false, issues } : { ok: true, operations: operations as WriteOp[] };
}
