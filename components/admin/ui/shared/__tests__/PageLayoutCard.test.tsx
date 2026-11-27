import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutCard } from "../PageLayoutCard";

type Row = { id: string; visible: boolean; title?: string };
const rows: Row[] = [{ id: "a", visible: true }, { id: "b", visible: true }];

test("renders rows, pinned + extra slots, and the editable-heading pencil", () => {
  render(
    <PageLayoutCard<Row>
      rows={rows} hidden={false}
      labelFor={(r) => `Section ${r.id}`}
      titleOf={(r) => r.title}
      onReorder={jest.fn()} onToggle={jest.fn()}
      onTitleChange={jest.fn()} onSubtitleChange={jest.fn()} onHiddenChange={jest.fn()}
      pinnedSlot={<div>PINNED</div>} extraSlot={<div>EXTRA</div>}
    />,
  );
  expect(screen.getByText("Section a")).toBeInTheDocument();
  expect(screen.getByText("PINNED")).toBeInTheDocument();
  expect(screen.getByText("EXTRA")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /edit heading/i }).length).toBe(2);
});

test("title edits flow through onTitleChange with the row id", () => {
  const onTitleChange = jest.fn();
  render(
    <PageLayoutCard<Row>
      rows={[{ id: "a", visible: true, title: "T" }]} hidden={false}
      labelFor={(r) => `Section ${r.id}`} titleOf={(r) => r.title}
      onReorder={jest.fn()} onToggle={jest.fn()}
      onTitleChange={onTitleChange} onSubtitleChange={jest.fn()} onHiddenChange={jest.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  const input = screen.getByDisplayValue("T");
  fireEvent.change(input, { target: { value: "T2" } });
  fireEvent.blur(input);
  expect(onTitleChange).toHaveBeenCalledWith("a", "T2");
});

