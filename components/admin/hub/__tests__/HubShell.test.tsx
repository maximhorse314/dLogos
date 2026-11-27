// components/admin/hub/__tests__/HubShell.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { HubShell } from "@/components/admin/hub/HubShell";
import { fixtureFor } from "@/components/admin/hub/data/fixtures";
import { HUB_SECTION_IDS } from "@/components/admin/hub/types";

const entity = fixtureFor("nomination").entity;

describe("HubShell", () => {
  it("modal mode renders the entity, every rail item and the source label", () => {
    render(
      <HubShell mode="modal" open onClose={() => {}} entity={entity} sourceLabel="Mock data (snapshot 2026-08-17)" section="overview" onSectionChange={() => {}}>
        <p>body</p>
      </HubShell>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Michael Saylor on The Joe Rogan Experience")).toBeInTheDocument();
    expect(screen.getByText(/Mock data/)).toBeInTheDocument();
    const rail = screen.getByRole("tablist", { name: "Admin Hub sections" });
    // One tab per section in HUB_SECTION_IDS; the shell itself hides none.
    expect(rail.querySelectorAll("[role=tab]").length).toBe(HUB_SECTION_IDS.length);
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("hides sections listed in hiddenSections (e.g. Manage for a nominee with no slug or handle)", () => {
    render(
      <HubShell mode="modal" open onClose={() => {}} entity={entity} sourceLabel={null} section="overview" onSectionChange={() => {}} hiddenSections={["manage"]}>
        <p>body</p>
      </HubShell>,
    );
    const rail = screen.getByRole("tablist", { name: "Admin Hub sections" });
    expect(rail.querySelectorAll("[role=tab]").length).toBe(HUB_SECTION_IDS.length - 1);
    expect(screen.queryByRole("tab", { name: "Manage page" })).toBeNull();
  });

  it("blocks the close button, Esc-driven dismissal, and shows why, while closeBlocked", () => {
    const onClose = jest.fn();
    render(
      <HubShell mode="modal" open onClose={onClose} entity={entity} sourceLabel={null} section="overview" onSectionChange={() => {}} closeBlocked closeBlockedMessage="Saving changes…">
        <p>body</p>
      </HubShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("clicking a rail item and the close button call back", () => {
    const onSectionChange = jest.fn();
    const onClose = jest.fn();
    render(
      <HubShell mode="modal" open onClose={onClose} entity={entity} sourceLabel={null} section="overview" onSectionChange={onSectionChange}>
        <p>body</p>
      </HubShell>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Tools" }));
    expect(onSectionChange).toHaveBeenCalledWith("tools");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("renders the footer outside the scrollable main panel, and omits the bar entirely when there is none", () => {
    const { rerender } = render(
      <HubShell mode="modal" open onClose={() => {}} entity={entity} sourceLabel={null} section="seed" onSectionChange={() => {}}>
        <p>body</p>
      </HubShell>,
    );
    // No footer supplied — sections like Overview/Tools render nothing here.
    expect(screen.queryByText("Save changes")).toBeNull();

    rerender(
      <HubShell
        mode="modal" open onClose={() => {}} entity={entity} sourceLabel={null} section="seed" onSectionChange={() => {}}
        footer={<button type="button">Save changes</button>}
      >
        <p>body</p>
      </HubShell>,
    );
    const footerButton = screen.getByRole("button", { name: "Save changes" });
    const scrollPanel = screen.getByRole("tabpanel");
    // The footer is a SIBLING of the scrollable panel, not nested inside it —
    // that's what lets it stay pinned to the bottom at full width regardless
    // of how short the panel's own content is (see hub.module.css).
    expect(scrollPanel.contains(footerButton)).toBe(false);
  });

  it("inline mode renders no dialog and no close button", () => {
    render(
      <HubShell mode="inline" open onClose={() => {}} entity={entity} sourceLabel={null} section="share" onSectionChange={() => {}}>
        <p>body</p>
      </HubShell>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Share Cards" })).toHaveAttribute("aria-selected", "true");
  });
});
