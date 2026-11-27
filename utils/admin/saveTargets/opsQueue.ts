// utils/admin/saveTargets/opsQueue.ts
//
// The per-section queue of pending CRUD operations the Manage and Seed review
// flows save: `deriveOpsQueue` diffs the editor's rows against the loaded
// originals into inserts / updates / deletes, which the server turns into
// writes (SEED_SECTIONS[id].buildWriteOps).
//
// New rows (no `id` yet) are classified as inserts; AI-drafted rows carry a
// `_tempId` (via `makeTempId`), which is stripped before the payload is sent.
// Generic over any row shape with optional `id`.

export type RowWithIdentity = { id?: string; _tempId?: string };

export type OpsQueue<T extends RowWithIdentity> = {
  /** Newly added rows (have `_tempId`, no `id`). */
  inserts: T[];
  /** Edited existing rows (have `id`). */
  updates: T[];
  /** Removed existing-row ids. */
  deletes: string[];
};

export const emptyQueue = <T extends RowWithIdentity>(): OpsQueue<T> => ({
  inserts: [],
  updates: [],
  deletes: [],
});

/** Total entries across all three partitions — "is anything pending?". */
export function queueSize<T extends RowWithIdentity>(queue: OpsQueue<T>): number {
  return queue.inserts.length + queue.updates.length + queue.deletes.length;
}

/**
 * Generate a fresh tempId. Module-local counter + random suffix is
 * enough — these only need to be unique within a single modal session.
 */
let __tempIdCounter = 0;
export function makeTempId(): string {
  __tempIdCounter += 1;
  return `t${__tempIdCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * One-shot snapshot diff for the marked-row model.
 *
 * Derives an `OpsQueue` by comparing `originals` (the server state when the
 * editor opened) against `rows` (the current editor state, which may contain
 * `_deleted`-marked rows and `_tempId` additions):
 *
 *   - `_deleted: true` rows with an `id`        → deletes (id collected)
 *   - Rows with `_tempId` and no `id`           → inserts (`_tempId` stripped)
 *   - Existing rows (by `id`) whose content or
 *     order-field value differs from originals  → updates
 *   - Unchanged existing rows                   → omitted
 *
 * When `opts.orderField` is provided the field is set from the row's position
 * in `rows` (ignoring `_deleted` rows for numbering) before diffing, so
 * reorders automatically produce update entries.
 *
 * Pure function — does not mutate either argument.
 */
export type MarkedRow = { id?: string; _tempId?: string; _deleted?: boolean };

export function deriveOpsQueue<T extends MarkedRow>(
  originals: T[],
  rows: T[],
  opts?: { orderField?: string; isBlankInsert?: (row: T) => boolean },
): OpsQueue<T> {
  const orderField = opts?.orderField;
  const isBlankInsert = opts?.isBlankInsert;

  // When an orderField is in play we stamp position-based order onto BOTH the
  // originals and the current rows before diffing. Stamping only the rows (the
  // old behavior) made EVERY row look changed on load — the originals came from
  // loadRows without an `order` field, so `{…}` vs `{…, order:0}` never matched
  // and the whole section read as dirty (→ it was always submitted even when the
  // admin never touched it). Stamping both means an untouched load produces no
  // diff, and only a real reposition yields an update.
  const stampedOriginals: T[] = originals.map((row, i) =>
    orderField && !row._deleted ? ({ ...row, [orderField]: i } as T) : row,
  );
  const originalsById = new Map<string, T>();
  for (const r of stampedOriginals) if (r.id) originalsById.set(r.id, r);

  const inserts: T[] = [];
  const updates: T[] = [];
  const deletes: string[] = [];

  // Assign order values to non-deleted rows if requested (position-based).
  let orderIdx = 0;
  const rowsWithOrder: T[] = rows.map((row) => {
    if (!orderField || row._deleted) return row;
    const withOrder = { ...row, [orderField]: orderIdx++ };
    return withOrder;
  });

  for (const row of rowsWithOrder) {
    if (row._deleted) {
      // Existing row soft-deleted
      if (row.id) deletes.push(row.id);
      continue;
    }
    if (!row.id) {
      // Drop blank/unstarted new rows: a row the admin added but never filled in
      // is not an insert — writing it would persist garbage (or fail server-side
      // validation). This mirrors getRowErrors treating a blank row as "not an
      // error", so the UI (no red), the gate (no block), and the save (no write)
      // all agree on what counts as an empty row.
      if (isBlankInsert && isBlankInsert(row)) continue;
      // Any non-deleted row without an `id` is a NEW row → insert. `_tempId`
      // (when present) is just a client-side identity marker; strip it. We no
      // longer REQUIRE `_tempId`: rows added through a review component's own
      // "Add" button don't always stamp one, and such rows were previously
      // dropped — classified as neither insert, update, nor delete — so brand-new
      // items silently failed to save. Treating every id-less row as an insert
      // fixes that for all multi-item sections (existing rows always carry an id).
      inserts.push(stripTempId(row) as T);
      continue;
    }
    if (row.id) {
      const original = originalsById.get(row.id);
      if (!original || !defaultIsEqual(original, row)) {
        updates.push(row);
      }
    }
  }

  return { inserts, updates, deletes };
}

/** Drop the client-side `_tempId` marker — it is not part of any wire schema. */
function stripTempId<T extends RowWithIdentity>(row: T): Omit<T, '_tempId'> {
  const rest = { ...row };
  delete (rest as { _tempId?: unknown })._tempId;
  return rest;
}

function stripIdentity<T extends RowWithIdentity>(row: T): Omit<T, 'id' | '_tempId'> {
  const rest = { ...row };
  delete (rest as { id?: unknown; _tempId?: unknown }).id;
  delete (rest as { id?: unknown; _tempId?: unknown })._tempId;
  return rest;
}

function defaultIsEqual<T extends RowWithIdentity>(a: T, b: T): boolean {
  return JSON.stringify(stripIdentity(a)) === JSON.stringify(stripIdentity(b));
}
