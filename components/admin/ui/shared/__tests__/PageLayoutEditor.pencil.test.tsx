import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutEditor } from "../PageLayoutEditor";

type Row = { id: string; visible: boolean; title?: string; subtitle?: string };
const rows: Row[] = [{ id: "a", visible: true, title: "Custom A" }];

function setup(onTitleChange = jest.fn(), onSubtitleChange = jest.fn()) {
  render(
    <PageLayoutEditor<Row>
      rows={rows}
      labelFor={(r) => `Label ${r.id}`}
      onReorder={jest.fn()}
      onToggle={jest.fn()}
      hidden={false}
      onHiddenChange={jest.fn()}
      editableHeadings
      titleOf={(r) => r.title}
      subtitleOf={(r) => r.subtitle}
      onTitleChange={onTitleChange}
      onSubtitleChange={onSubtitleChange}
    />,
  );
  return { onTitleChange, onSubtitleChange };
}

test("collapsed by default: shows the label, no title/subtitle inputs", () => {
  setup();
  expect(screen.getByText("Label a")).toBeInTheDocument();
  expect(screen.queryByDisplayValue("Custom A")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /edit heading/i })).toBeInTheDocument();
});

test("clicking the pencil reveals the title input and a subtitle input", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  expect(screen.getByDisplayValue("Custom A")).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/add a subtitle/i)).toBeInTheDocument();
});

test("clicking the pencil again collapses back to the label", () => {
  setup();
  const pencil = screen.getByRole("button", { name: /edit heading/i });
  fireEvent.click(pencil);
  fireEvent.click(pencil);
  expect(screen.queryByDisplayValue("Custom A")).not.toBeInTheDocument();
});
