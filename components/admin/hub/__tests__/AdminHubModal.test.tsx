// components/admin/hub/__tests__/AdminHubModal.test.tsx
import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

jest.mock("@/lib/share-templates/render", () => ({ ...jest.requireActual("@/lib/share-templates/render"), exportToBlob: jest.fn(async () => new Blob([])) }));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

/** Rendered inside an awaited `act`: React 19 retries a render that suspended on a hub read only there. */
async function setup(
  section: "overview" | "tools" | "compose" | "causes" = "overview",
  viewer: "admin" | "manager" = "admin",
  kind: "podcast" | "speaker" | "nomination" = "podcast",
) {
  const onSectionChange = jest.fn();
  const onClose = jest.fn();
  const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "a@dlogos.xyz" });
  await act(async () => {
    render(
      <><AdminHubModal entity={fixtureFor(kind).entity} source={source} open section={section} onClose={onClose} onSectionChange={onSectionChange} viewer={viewer} />
      </>,
    );
  });
  return { onSectionChange, onClose };
}

describe("AdminHubModal", () => {
  it("renders the shell with the overview section by default", async () => {
    await setup("overview");
    expect(await screen.findByRole("heading", { name: "Momentum" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });
  it("renders the section the URL asked for and switches through the rail", async () => {
    const { onSectionChange } = await setup("tools");
    expect(await screen.findByRole("heading", { name: "Tools" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Milestones" }));
    expect(onSectionChange).toHaveBeenCalledWith("milestones");
  });
  it("gives a podcast manager everything but Milestones and Composer, with Managers in Overview", async () => {
    await setup("overview", "manager");
    expect(await screen.findByRole("heading", { name: "Managers" })).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Overview", "Seed with AI", "Manage page", "Share Cards", "Tools"]);
    expect(screen.getByRole("button", { name: /view as a fan/i })).toBeInTheDocument();
  });
  /**
   * Causes is a NOMINATION's pledge recipients, and its route is `requireAdmin`: a podcast
   * manager's hub must not list a tab whose every call answers 403.
   */
  it("gives a dLogos admin on a nomination the Causes tab after Manage page, then Catalysts", async () => {
    await setup("overview", "admin", "nomination");
    await screen.findByRole("heading", { name: "Momentum" });
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Overview", "Seed with AI", "Manage page", "Causes", "Catalysts", "Share Cards", "Milestones", "Composer", "Tools"]);
  });
  it("opens the Causes section for an admin on ?hub=causes", async () => {
    await setup("causes", "admin", "nomination");
    expect(await screen.findByRole("heading", { name: "Causes" })).toBeInTheDocument();
    expect(await screen.findAllByTestId("hub-cause-slot")).toHaveLength(3);
  });
  it("never shows Causes to a podcast manager, even on a nomination", async () => {
    await setup("overview", "manager", "nomination");
    await screen.findByRole("heading", { name: "Momentum" });
    expect(screen.queryByRole("tab", { name: "Causes" })).toBeNull();
  });
  it("sends a manager's ?hub=causes link to Overview", async () => {
    await setup("causes", "manager", "nomination");
    expect(await screen.findByRole("heading", { name: "Momentum" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });
  it("offers Causes on a podcast too, for the causes every nomination on the show falls back to", async () => {
    await setup("causes", "admin", "podcast");
    expect(await screen.findByRole("heading", { name: "Causes" })).toBeInTheDocument();
    expect(await screen.findAllByTestId("hub-cause-slot")).toHaveLength(3);
  });
  it("never offers Causes on a speaker", async () => {
    await setup("overview", "admin", "speaker");
    await screen.findByRole("heading", { name: "Momentum" });
    expect(screen.queryByRole("tab", { name: "Causes" })).toBeNull();
  });
  it("sends a manager's link to a hidden section to Overview", async () => {
    await setup("compose", "manager");
    expect(await screen.findByRole("heading", { name: "Momentum" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });
});
