// components/admin/hub/__tests__/ToolsSection.test.tsx
import React from "react";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ToolsSection } from "@/components/admin/hub/sections/ToolsSection";

describe("ToolsSection", () => {
  it("groups the tools that apply to the kind and opens through the source", async () => {
    const announce = jest.fn();
    await renderWithHub(<ToolsSection />, { kind: "speaker", announce });
    await screen.findByText("Content");
    expect(screen.getByText("People")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Replace photo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manage sponsors/ })).toBeNull();
    // Bulk-create IS a speaker tool: the pencil offers "Bulk Create Nominations"
    // in the speaker context (select podcasts for this person), so the registry
    // lists it for that kind and the Votes group appears. Per-vote tools do not.
    expect(screen.getByRole("button", { name: /Bulk create nominations/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add votes/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Replace photo/ }));
    expect(announce).toHaveBeenCalledWith("Opens Replace photo on the live page.");
  });

  it("nomination gets all four groups", async () => {
    await renderWithHub(<ToolsSection />, { kind: "nomination" });
    for (const g of ["Content", "People", "Votes", "Toggles"]) expect(await screen.findByText(g)).toBeInTheDocument();
  });
});
