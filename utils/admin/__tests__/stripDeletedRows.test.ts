import { stripDeletedRows } from "../stripDeletedRows";

test("drops rows marked _deleted, keeps the rest in order", () => {
  const rows = [{ id: "a" }, { id: "b", _deleted: true }, { _tempId: "t", text: "new" }];
  expect(stripDeletedRows(rows)).toEqual([{ id: "a" }, { _tempId: "t", text: "new" }]);
});

test("returns a new array and never mutates the input", () => {
  const rows = [{ id: "a", _deleted: true }];
  const out = stripDeletedRows(rows);
  expect(out).toEqual([]);
  expect(rows).toHaveLength(1);
});
