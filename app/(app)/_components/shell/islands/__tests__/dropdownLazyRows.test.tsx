import React, { type ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { DropdownMenuImpl } from "../DropdownMenuImpl";

/**
 * The Admin menu opened on dlogos.xyz as an empty strip (2026-10-08). The rows
 * are server elements handed to this client menu, and in a production payload
 * React can hand one over as a LAZY node (`$$typeof: react.lazy`, its chunk as
 * `_payload`) rather than a plain element. `DropdownMenuItem asChild` is Radix's
 * Slot, and Slot 1.2.3 renders nothing for a child that is not a plain element,
 * so every row vanished while the panel still drew. Radix 1.2.4 unwraps lazy
 * children; this menu does the same.
 */

/** A lazy node as the Flight client makes one: an already-read chunk behind `react.lazy`. */
function lazyNode(element: ReactElement): ReactElement {
  const chunk = Object.assign(Promise.resolve(element), { status: "fulfilled", value: element });
  return {
    $$typeof: Symbol.for("react.lazy"),
    _payload: chunk,
    _init: (p: typeof chunk) => p.value,
  } as unknown as ReactElement;
}

describe("DropdownMenuImpl rows", () => {
  it("renders a row the server handed over as a lazy node", () => {
    render(
      <DropdownMenuImpl
        open
        onOpenChange={() => undefined}
        trigger="Admin"
        triggerClassName=""
        align="start"
        contentClassName=""
        items={[
          { node: lazyNode(<a href="#dashboard">Dashboard</a>) },
          { node: <button type="button">View as a fan</button> },
        ]}
      />,
    );
    expect(screen.getByRole("menuitem", { name: "Dashboard" })).toHaveAttribute("href", "#dashboard");
    expect(screen.getByRole("menuitem", { name: "View as a fan" })).toBeInTheDocument();
  });
});
