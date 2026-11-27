// utils/admin/saveTargets/__tests__/deriveOpsQueue.test.ts
import { deriveOpsQueue, MarkedRow } from "../opsQueue";

type TestRow = MarkedRow & { title?: string; order?: number };

test("delete existing → deletes; restore (no _deleted) → no entry", () => {
  const originals: TestRow[] = [{ id: "a", title: "A" }];
  expect(deriveOpsQueue(originals, [{ id: "a", title: "A", _deleted: true }]).deletes).toEqual(["a"]);
  expect(deriveOpsQueue(originals, [{ id: "a", title: "A" }]).deletes).toEqual([]);
});

test("add (_tempId) → inserts without _tempId; edit existing → updates by id", () => {
  const originals: TestRow[] = [{ id: "a", title: "A" }];
  const rows: TestRow[] = [{ id: "a", title: "A2" }, { _tempId: "t1", title: "New" }];
  const q = deriveOpsQueue(originals, rows);
  expect(q.updates).toEqual([{ id: "a", title: "A2" }]);
  expect(q.inserts).toEqual([{ title: "New" }]);
});

test("new row WITHOUT a _tempId is still classified as an insert", () => {
  // Regression: rows added via a review component's own "Add" button don't always
  // carry a _tempId. Such id-less rows must still insert (was a silent-drop bug
  // affecting catalysts, embedded media, and every multi-item section).
  const originals: TestRow[] = [{ id: "a", title: "A" }];
  const rows: TestRow[] = [{ id: "a", title: "A" }, { title: "Brand new" }];
  const q = deriveOpsQueue(originals, rows);
  expect(q.inserts).toEqual([{ title: "Brand new" }]);
  expect(q.updates).toEqual([]);
  expect(q.deletes).toEqual([]);
});

test("unchanged existing → no update", () => {
  const originals: TestRow[] = [{ id: "a", title: "A" }];
  const q = deriveOpsQueue(originals, [{ id: "a", title: "A" }]);
  expect(q.updates).toEqual([]);
});

test("orderField: untouched load (originals lack the order field) produces NO updates", () => {
  // Regression: loadRows returns rows without `order`; deriveOpsQueue stamps it by
  // position. If only the drafts were stamped, every row read as changed and the
  // section was always submitted. Stamping both → an untouched load is clean.
  const originals: TestRow[] = [{ id: "a", title: "A" }, { id: "b", title: "B" }];
  const rows: TestRow[] = [{ id: "a", title: "A" }, { id: "b", title: "B" }];
  const q = deriveOpsQueue(originals, rows, { orderField: "order" });
  expect(q.updates).toEqual([]);
  expect(q.inserts).toEqual([]);
  expect(q.deletes).toEqual([]);
});

test("reorder with orderField → updates carry new position-derived order", () => {
  // originals: b.order=0, a.order=1
  // rows (new order): [a, b] → position-assigned: a.order=0, b.order=1
  // Both changed from originals (b: 0→1, a: 1→0) so both appear in updates.
  const originals: TestRow[] = [{ id: "b", order: 0 }, { id: "a", order: 1 }];
  const rows: TestRow[] = [{ id: "a", order: 0 }, { id: "b", order: 1 }];
  const q = deriveOpsQueue(originals, rows, { orderField: "order" });
  expect(q.updates).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "a", order: 0 }),
    expect.objectContaining({ id: "b", order: 1 }),
  ]));
  expect(q.updates).toHaveLength(2);
});
