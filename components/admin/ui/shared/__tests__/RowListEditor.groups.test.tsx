import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { RowListEditor } from "../RowListEditor";

type Row = { id?: string; _tempId?: string; text: string };

function renderEditor(items: Row[], extra: Partial<React.ComponentProps<typeof RowListEditor<Row>>> = {}) {
  const onChange = jest.fn();
  render(
    <RowListEditor<Row>
      items={items}
      onChange={onChange}
      renderRow={(item, _i, on) => (
        <input data-testid={`row-${item.id ?? item._tempId ?? item.text}`} value={item.text}
          onChange={(e) => on({ ...item, text: e.target.value })} />
      )}
      {...extra}
    />,
  );
  return { onChange };
}

test("an existing row (id) renders in the solid existing card, not a dashed group", () => {
  renderEditor([{ id: "r1", text: "saved" }]);
  expect(screen.getByTestId("row-list-shell").querySelector("[data-row-list-existing]")).toBeInTheDocument();
  expect(screen.queryByText("New (unsaved)")).not.toBeInTheDocument();
  expect(screen.queryByText("AI drafted")).not.toBeInTheDocument();
});

test("a markerless row renders in the blue 'New (unsaved)' group — even as the only item", () => {
  renderEditor([{ text: "fresh" }]);
  const blue = screen.getByText("New (unsaved)").closest("[data-row-list-new]")!;
  expect(within(blue as HTMLElement).getByTestId("row-fresh")).toBeInTheDocument();
  // never the solid card:
  expect(document.querySelector("[data-row-list-existing]")).toBeNull();
});

test("a _tempId row (no id) renders in the gold 'AI drafted' group", () => {
  renderEditor([{ _tempId: "t1", text: "generated" }]);
  const gold = screen.getByText("AI drafted").closest("[data-row-list-ai]")!;
  expect(within(gold as HTMLElement).getByTestId("row-t1")).toBeInTheDocument();
});

test("all three groups coexist and route by marker", () => {
  renderEditor([{ id: "r1", text: "saved" }, { text: "manual" }, { _tempId: "t1", text: "ai" }]);
  expect(document.querySelector("[data-row-list-existing]")).toBeInTheDocument();
  expect(screen.getByText("New (unsaved)")).toBeInTheDocument();
  expect(screen.getByText("AI drafted")).toBeInTheDocument();
});

test("the internal Add button emits a MARKERLESS row (no _tempId, no id)", () => {
  const { onChange } = renderEditor([], { onAddRow: () => ({ text: "" }), addLabel: "Add row" });
  fireEvent.click(screen.getByRole("button", { name: /add row/i }));
  const next: Row[] = onChange.mock.calls[0][0];
  expect(next).toHaveLength(1);
  expect(next[0]._tempId).toBeUndefined();
  expect(next[0].id).toBeUndefined();
});

test("pagination applies to the existing group only", () => {
  const existing = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, text: `e${i}` }));
  renderEditor(existing, { pageSize: 10 });
  expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();

  const ai = Array.from({ length: 12 }, (_, i) => ({ _tempId: `t${i}`, text: `a${i}` }));
  render(
    <RowListEditor<Row> items={ai} onChange={jest.fn()}
      renderRow={(it) => <span>{it.text}</span>} pageSize={10} />,
  );
  // AI group is not paginated → all 12 shown, no second paginator added.
  expect(screen.getAllByText(/Page 1 of 2/)).toHaveLength(1);
});
