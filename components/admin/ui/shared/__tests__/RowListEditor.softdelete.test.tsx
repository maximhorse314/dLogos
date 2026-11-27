// components/admin/ui/shared/__tests__/RowListEditor.softdelete.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { RowListEditor } from "../RowListEditor";

type Row = { id?: string; _tempId?: string; _deleted?: boolean; text: string };

function setup(items: Row[]) {
  const onChange = jest.fn();
  render(
    <RowListEditor<Row>
      items={items}
      onChange={onChange}
      renderRow={(item, _idx, onItemChange) => (
        <input
          data-testid={`row-${item.id ?? item._tempId}`}
          value={item.text}
          onChange={(e) => onItemChange({ ...item, text: e.target.value })}
        />
      )}
    />,
  );
  return { onChange };
}

test("clicking Delete on an existing row keeps it in the array with _deleted:true", () => {
  const { onChange } = setup([{ id: "r1", text: "Hello" }]);

  fireEvent.click(screen.getByTitle("Delete row"));

  expect(onChange).toHaveBeenCalledTimes(1);
  const next: Row[] = onChange.mock.calls[0][0];
  expect(next).toHaveLength(1);
  expect(next[0]).toMatchObject({ id: "r1", _deleted: true });
});

test("deleted row renders with overlay and Restore button; edit controls suppressed", () => {
  setup([{ id: "r1", text: "Hello", _deleted: true }]);

  expect(screen.getByRole("button", { name: /restore/i })).toBeInTheDocument();
  // The row input should not be editable (no edit input rendered for deleted row)
  expect(screen.queryByTestId("row-r1")).not.toBeInTheDocument();
});

test("clicking Restore clears _deleted", () => {
  const { onChange } = setup([{ id: "r1", text: "Hello", _deleted: true }]);

  fireEvent.click(screen.getByRole("button", { name: /restore/i }));

  expect(onChange).toHaveBeenCalledTimes(1);
  const next: Row[] = onChange.mock.calls[0][0];
  expect(next[0]).not.toHaveProperty("_deleted", true);
});

test("clicking Delete on a _tempId-only row soft-deletes it (kept + restorable, like existing rows)", () => {
  const { onChange } = setup([{ _tempId: "t1", text: "New" }]);

  fireEvent.click(screen.getByTitle("Delete row"));

  // Consistent with existing rows: soft-delete (kept with _deleted), not filtered
  // out — so delete/restore behaves identically across the manage + seed flows.
  expect(onChange).toHaveBeenCalledTimes(1);
  const next: Row[] = onChange.mock.calls[0][0];
  expect(next).toHaveLength(1);
  expect(next[0]).toMatchObject({ _tempId: "t1", _deleted: true });
});
