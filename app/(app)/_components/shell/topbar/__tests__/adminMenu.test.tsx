import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdminMenu } from "../AdminMenu";
// The menu's dropdown arrives through `LazyDropdown`'s `import()`. Loading the module here, with the
// test file (outside any test timeout), lets that import resolve at once, so the test does not race
// the module's first transform under full-suite load.
import "../../islands/DropdownMenuImpl";

/**
 * The Admin menu opened on dlogos.xyz as an empty strip (2026-10-08): the panel
 * drew, its rows did not. Opening it must show the rows.
 */
describe("AdminMenu", () => {
  it("opens with its rows", async () => {
    render(<AdminMenu />);
    fireEvent.pointerDown(screen.getByRole("button", { name: /Admin/ }), { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("button", { name: /Admin/ }));
    expect(await screen.findByRole("menuitem", { name: /View as a fan/i })).toBeInTheDocument();
    // /admin is mounted as is (legacy/to-port/README.md); the prototypes are offline until ported.
    expect(screen.getByRole("menuitem", { name: "Dashboard" })).toHaveAttribute("href", "/admin");
    expect(screen.queryByRole("menuitem", { name: "Prototypes" })).toBeNull();
  });
});
