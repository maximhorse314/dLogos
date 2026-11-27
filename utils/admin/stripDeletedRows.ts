// utils/admin/stripDeletedRows.ts
//
// The shared RowListEditor soft-deletes (keeps the row with `_deleted: true`
// so it stays restorable). Legacy save handlers map their draft array straight
// to the API payload, so they MUST drop soft-deleted rows before persisting —
// otherwise a row the admin deleted would be saved. Pure; never mutates input.
//
// The generic is unconstrained so that callers whose row types are plain data
// shapes (no `_deleted` field declared) can pass them directly without casts.
// The `_deleted` check is done via a runtime property access (safe because
// accessing a missing property returns `undefined`, which is falsy).
export function stripDeletedRows<T>(rows: T[]): T[] {
  return rows.filter((r) => !(r as { _deleted?: boolean })?._deleted);
}
