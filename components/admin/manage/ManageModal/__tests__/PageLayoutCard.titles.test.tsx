import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutCard } from "../PageLayoutCard";

// Minimal nomination rows (reorderable section with an override).
const rows = [{ id: "voices", visible: true, order: 1, title: "What People Say" }] as any;

test("nomination layout card exposes the pencil and routes title edits by page_config id", () => {
  const onTitleChange = jest.fn();
  render(
    <PageLayoutCard
      rows={rows} hidden={false} activitySpeed={30}
      onToggle={jest.fn()} onReorder={jest.fn()} onHiddenChange={jest.fn()}
      onActivitySpeedChange={jest.fn()}
      onTitleChange={onTitleChange} onSubtitleChange={jest.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  const input = screen.getByDisplayValue("What People Say");
  fireEvent.change(input, { target: { value: "Voices" } });
  fireEvent.blur(input);
  expect(onTitleChange).toHaveBeenCalledWith("voices", "Voices");
});
