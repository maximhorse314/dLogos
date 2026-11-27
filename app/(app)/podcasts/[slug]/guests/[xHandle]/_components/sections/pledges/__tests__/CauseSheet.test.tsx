import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { CauseSheetTrigger } from "../CauseSheet";
import { causeDescriptionParagraphs } from "../causeDescription";

function renderTrigger() {
  return render(
    <CauseSheetTrigger label="About Parents Involved" preview={<span>Short mission…</span>}>
      <h2>Parents Involved</h2>
      <p>The whole mission, every word of it.</p>
    </CauseSheetTrigger>,
  );
}

describe("CauseSheetTrigger", () => {
  it("shows only the preview until it is opened", () => {
    renderTrigger();
    expect(screen.getByRole("button", { name: "About Parents Involved" })).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the full cause in a dialog", () => {
    renderTrigger();
    fireEvent.click(screen.getByRole("button", { name: "About Parents Involved" }));

    const dialog = screen.getByRole("dialog", { name: "About Parents Involved" });
    expect(within(dialog).getAllByText("The whole mission, every word of it.").length).toBeGreaterThan(0);
  });

  it("closes on the close button and on Escape", () => {
    renderTrigger();
    const open = () => fireEvent.click(screen.getByRole("button", { name: "About Parents Involved" }));

    open();
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("causeDescriptionParagraphs", () => {
  it("keeps the paragraphs of the fuller description, without markdown", () => {
    expect(
      causeDescriptionParagraphs({
        display_description: "Short line.",
        long_description: "The **first** paragraph.\n\nThe second\nparagraph.",
      }),
    ).toEqual(["The first paragraph.", "The second paragraph."]);
  });

  it("falls back to the display description when it is the fuller one", () => {
    expect(
      causeDescriptionParagraphs({ display_description: "A longer display description.", long_description: "Short." }),
    ).toEqual(["A longer display description."]);
  });

  it("says nothing when there is no description", () => {
    expect(causeDescriptionParagraphs({ display_description: "", long_description: null })).toEqual([]);
  });
});
