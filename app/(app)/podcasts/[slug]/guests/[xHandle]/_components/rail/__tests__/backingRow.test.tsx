import React from "react";
import { render, screen } from "@testing-library/react";
import { BackingRow } from "../BackingRow";

/**
 * Vote and Pledge sit together on the sign card. The "OR" divider that used to split them
 * read as a choice between the two, when a fan can (and often does) do both.
 */
describe("BackingRow", () => {
  it("renders no OR divider, even when a caller still asks for one", () => {
    // The sign card used to pass `withDivider`; the prop is gone, so a stale caller is typed loosely here.
    const legacy = { withDivider: true } as Record<string, unknown>;
    render(<BackingRow pledge boost pledgeHref="/nominate?entry=pledge" boostHref="/nominate?entry=boost" {...legacy} />);
    expect(screen.queryByText("OR")).toBeNull();
    expect(screen.getByRole("link", { name: /pledge/i })).toBeTruthy();
  });

  /*
   * THE TOOLTIP MUST NOT LIVE INSIDE THE BUTTON (2026-10-07 review). Both buttons wear the
   * global `gradient-btn`, which sets `overflow: hidden` for its gleam, so a bubble rendered
   * inside one was clipped to a strip along its top edge.
   */
  it("keeps each tooltip outside the clipping button", () => {
    render(<BackingRow pledge boost pledgeHref="/nominate?entry=pledge" boostHref="/nominate?entry=boost" />);
    const tips = screen.getAllByRole("tooltip", { hidden: true });
    expect(tips).toHaveLength(2);
    for (const tip of tips) expect(tip.closest(".gradient-btn")).toBeNull();
  });

  it("renders nothing when neither backing action is offered", () => {
    const { container } = render(<BackingRow pledge={false} boost={false} pledgeHref="/a" boostHref="/b" />);
    expect(container.firstChild).toBeNull();
  });
});
