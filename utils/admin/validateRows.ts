// utils/admin/validateRows.ts
//
// Shared row-level zod validation for the admin review sections. One helper used
// by BOTH the inline review UI (RowListEditor — per-field destructive styling +
// messages) and the save gate (block + sonner) in the seed and manage flows, so
// "what's valid" has a single definition per section (its row schema).

import type { ZodTypeAny } from "zod";

export type FieldErrors = Record<string, string>;

// Internal markers on review rows that aren't part of the section's row schema —
// stripped before validation so they never count as "unknown key" / missing.
const ROW_MARKERS = new Set(["id", "_tempId", "_deleted"]);

function stripMarkers(row: unknown): unknown {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (!ROW_MARKERS.has(k)) out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Blank-row detection (schema-aware)
// ---------------------------------------------------------------------------
// A freshly-added row the admin hasn't filled in yet is "unstarted", not
// "invalid" — flagging its required fields red (and blocking the save) is just
// noise. We treat such a row as blank: no errors, and the save drops it.
//
// "Content" fields are the free-entry ones (text, arrays). Enums and booleans
// are SELECTORS — every new row has one set by default (e.g. type='statement',
// a "feature on" toggle), so they never signal that the admin started editing.
// A row is blank iff every content field is empty (or still at its schema
// default) regardless of selector values.

type ZodDefLike = { _def?: { typeName?: string; innerType?: unknown; schema?: unknown; shape?: unknown; defaultValue?: () => unknown } };

// Peel ZodDefault/Optional/Nullable wrappers; return the base field + any default.
function unwrapField(field: unknown): { base: ZodDefLike | undefined; def: unknown } {
  let f = field as ZodDefLike | undefined;
  let dflt: unknown;
  while (f?._def) {
    const tn = f._def.typeName;
    if (tn === "ZodDefault") {
      try { dflt = f._def.defaultValue?.(); } catch { /* ignore */ }
      f = f._def.innerType as ZodDefLike;
      continue;
    }
    if (tn === "ZodOptional" || tn === "ZodNullable") {
      f = f._def.innerType as ZodDefLike;
      continue;
    }
    break;
  }
  return { base: f, def: dflt };
}

function objectShape(schema: ZodTypeAny): Record<string, unknown> | null {
  let s = schema as unknown as ZodDefLike | undefined;
  while (s?._def) {
    const tn = s._def.typeName;
    if (tn === "ZodObject") {
      const shape = s._def.shape;
      return (typeof shape === "function" ? (shape as () => Record<string, unknown>)() : shape) as Record<string, unknown>;
    }
    if (tn === "ZodEffects") { s = s._def.schema as ZodDefLike; continue; }
    if (tn === "ZodDefault" || tn === "ZodOptional" || tn === "ZodNullable") { s = s._def.innerType as ZodDefLike; continue; }
    break;
  }
  return null;
}

function isSelectorField(base: ZodDefLike | undefined): boolean {
  const tn = base?._def?.typeName;
  return tn === "ZodEnum" || tn === "ZodNativeEnum" || tn === "ZodBoolean";
}

/**
 * True when a row is "unstarted": every CONTENT field (non-selector) in the
 * schema is empty, empty-array, or still at its declared default. Selector
 * fields (enums/booleans) are ignored. Returns false if the schema isn't a
 * plain object (can't reason about fields) so callers fall back to validating.
 */
export function isBlankRow(schema: ZodTypeAny, row: unknown): boolean {
  if (!row || typeof row !== "object" || Array.isArray(row)) return false;
  const shape = objectShape(schema);
  if (!shape) return false;
  const obj = stripMarkers(row) as Record<string, unknown>;
  let sawContentField = false;
  for (const key of Object.keys(shape)) {
    const { base, def } = unwrapField(shape[key]);
    if (isSelectorField(base)) continue; // selectors don't signal "started"
    sawContentField = true;
    const v = obj[key];
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      if (v.trim() === "") continue;
      return false;
    }
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      return false;
    }
    if (def !== undefined && JSON.stringify(v) === JSON.stringify(def)) continue;
    return false; // some other non-empty content value
  }
  return sawContentField;
}

/**
 * Validate one row against a schema. Returns a map of fieldKey -> first message
 * for invalid fields, or null when the row is valid. Soft-deleted rows are
 * treated as valid (they won't be written). Nested paths collapse to their top
 * key (e.g. `sources.0.url` -> `sources`) so the matching field highlights.
 */
export function getRowErrors(schema: ZodTypeAny, row: unknown): FieldErrors | null {
  if (row && typeof row === "object" && (row as { _deleted?: boolean })._deleted) return null;
  // An unstarted (blank) row isn't invalid — it's just not filled in yet. Don't
  // flag its required fields red; the save drops it. Keeps the gate honest: the
  // same blank row that shows no error also doesn't block (and isn't written).
  if (isBlankRow(schema, row)) return null;
  const res = schema.safeParse(stripMarkers(row));
  if (res.success) return null;
  const errors: FieldErrors = {};
  for (const issue of res.error.issues) {
    const key = (issue.path[0] ?? "_row").toString();
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/**
 * Validate every row. Returns the per-row error maps (null = valid) and whether
 * any row is invalid. `rows` may be a single-item array for singleItem sections.
 */
export function validateRows(
  schema: ZodTypeAny,
  rows: unknown[],
): { rowErrors: (FieldErrors | null)[]; anyInvalid: boolean } {
  const rowErrors = rows.map((r) => getRowErrors(schema, r));
  return { rowErrors, anyInvalid: rowErrors.some((e) => e !== null) };
}

/**
 * Flatten a section's row validation into human strings for the header info
 * tooltip, e.g. "Row 2 · url: Invalid url". Single-row (singleItem) sections omit
 * the "Row N ·" prefix. Used so errors on a collapsed/paginated row stay
 * discoverable from the section header.
 */
export function rowErrorMessages(schema: ZodTypeAny, rows: unknown[]): string[] {
  const { rowErrors } = validateRows(schema, rows);
  const single = rows.length <= 1;
  const out: string[] = [];
  rowErrors.forEach((errs, i) => {
    if (!errs) return;
    for (const [field, msg] of Object.entries(errs)) {
      out.push(single ? `${field}: ${msg}` : `Row ${i + 1} · ${field}: ${msg}`);
    }
  });
  return out;
}

/**
 * Save-gate helper: given sections (each with an optional rowSchema) and the
 * current rows per section, return the ids of sections that contain invalid
 * rows. Sections without a schema are skipped. Callers pass only the sections
 * they intend to save (e.g. dirty ones), so untouched/pre-existing invalid data
 * elsewhere never blocks an unrelated save.
 */
export function findInvalidSections(
  sections: { id: string; rowSchema?: ZodTypeAny }[],
  rowsBySection: Record<string, unknown[]>,
): string[] {
  const out: string[] = [];
  for (const s of sections) {
    if (!s.rowSchema) continue;
    if (validateRows(s.rowSchema, rowsBySection[s.id] ?? []).anyInvalid) out.push(s.id);
  }
  return out;
}
