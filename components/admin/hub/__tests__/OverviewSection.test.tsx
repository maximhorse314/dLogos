// components/admin/hub/__tests__/OverviewSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { OverviewSection } from "@/components/admin/hub/sections/OverviewSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

const noop = () => {};

describe("OverviewSection", () => {
  it("renders six momentum cells, real numbers with units, and the next milestone", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination" });
    await screen.findByText("Momentum");
    const cells = await screen.findAllByTestId("hub-stat");
    expect(cells.length).toBe(6);
    expect(screen.getByText("333")).toBeInTheDocument();
    expect(screen.getByText(/Votes at 500/)).toBeInTheDocument();
  });

  it("separates a read that answered nothing from a read that did not answer, and never draws 0", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "speaker" });
    const cells = await screen.findAllByTestId("hub-stat");
    // No posts yet is an answer: "unknown" there would claim the read failed.
    const last = cells.find((c) => c.textContent?.includes("Last post"))!;
    expect(last.textContent).toMatch(/No post yet/);
    expect(last.textContent).not.toMatch(/unknown/);
    // The 7-day window genuinely has no source for a speaker, so it stays unknown.
    const week = cells.find((c) => c.textContent?.includes("last 7 days"))!;
    expect(week.textContent).toMatch(/unknown/);
    for (const c of cells) expect(c.textContent).not.toMatch(/\b0\b/);
  });

  it("shows seeded and not-seeded chips and the Seed button switches to the Seed rail section", async () => {
    const onGoToSection = jest.fn();
    await renderWithHub(<OverviewSection onGoToSection={onGoToSection} />, { kind: "podcast" });
    await screen.findAllByText("Seeded");
    expect(screen.getByText("Seeding")).toBeInTheDocument();
    expect(screen.getAllByText("Not seeded").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Seed with AI" }));
    expect(onGoToSection).toHaveBeenCalledWith("seed");
  });

  it("renders Notes inside Overview, directly below Seeding", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination" });
    const seedingTitle = await screen.findByText("Seeding");
    const notesTitle = await screen.findByText("Notes");
    // DOCUMENT_POSITION_FOLLOWING (4) means notesTitle comes after seedingTitle in source order.
    const position = seedingTitle.compareDocumentPosition(notesTitle);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The notes themselves render here too, not just the section heading.
    const notes = await screen.findAllByTestId("hub-note");
    expect(notes.length).toBeGreaterThan(0);
  });

  it("shows the Display (view-override) control for a speaker entity, after Seeding and before Notes", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "speaker" });
    const seedingTitle = await screen.findByText("Seeding");
    const displayTitle = await screen.findByText("Display");
    const notesTitle = await screen.findByText("Notes");
    expect(seedingTitle.compareDocumentPosition(displayTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(displayTitle.compareDocumentPosition(notesTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Auto (based on follower count)")).toBeInTheDocument();
  });

  it("has no Display control for podcast/nomination entities — no fan/speaker duality to override", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "podcast" });
    await screen.findByText("Seeding");
    expect(screen.queryByText("Display")).not.toBeInTheDocument();
  });
});

describe("OverviewSection pledging switch (podcast)", () => {
  it("leads a podcast's Overview with the pledging switch, above Momentum, and says it is off", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "podcast" });
    const pledgingTitle = await screen.findByRole("heading", { name: "Pledging" });
    const momentumTitle = await screen.findByRole("heading", { name: "Momentum" });
    expect(pledgingTitle.compareDocumentPosition(momentumTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await screen.findByText(/Off\. Fans cannot pledge/)).toBeInTheDocument();
  });

  it("turns pledging on for the whole show through the data source, then says it is on", async () => {
    const { source, entity } = await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "podcast" });
    const save = jest.spyOn(source, "savePledgeEnabled");
    fireEvent.click(await screen.findByRole("button", { name: "Turn pledging on" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(entity, true));
    expect(await screen.findByText(/On for every nomination on this show/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn pledging off" })).toBeInTheDocument();
  });

  // pledge_enabled_by_default (2026-10-12): a show with no switch of its own reads as on
  // BY DEFAULT, never as a switch somebody turned on for it.
  it("says a show that never set its switch is on by default", async () => {
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const read = source.overview.bind(source);
    jest.spyOn(source, "overview").mockImplementation(async (entity) => ({
      ...(await read(entity)),
      pledgeEnabled: true,
      pledgeEnabledIsDefault: true,
    }));
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "podcast", source });
    expect(await screen.findByText(/On by default: this show has no switch of its own/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn pledging off" })).toBeInTheDocument();
  });

  it("has no pledging switch on a speaker", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "speaker" });
    await screen.findByText("Momentum");
    expect(screen.queryByText("Pledging")).not.toBeInTheDocument();
  });
});

describe("OverviewSection pledging setting (nomination)", () => {
  it("leads a nomination's Overview with its own setting, following the show by default", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination" });
    const pledgingTitle = await screen.findByRole("heading", { name: "Pledging" });
    const momentumTitle = await screen.findByRole("heading", { name: "Momentum" });
    expect(pledgingTitle.compareDocumentPosition(momentumTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // "Use show" says what the show is set to today.
    expect(screen.getByRole("button", { name: "Use show (off)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Follows the show, which does not take pledges/)).toBeInTheDocument();
  });

  it("turns pledging on for this one nomination through the data source", async () => {
    const { source, entity } = await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination" });
    const save = jest.spyOn(source, "saveNominationPledgeOverride");
    fireEvent.click(await screen.findByRole("button", { name: "On" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(entity, true));
    expect(await screen.findByText(/On for this nomination, whatever the show is set to/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "On" })).toHaveAttribute("aria-pressed", "true");
  });

  it("goes back to the show's switch with null", async () => {
    const { source, entity } = await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination" });
    const save = jest.spyOn(source, "saveNominationPledgeOverride");
    fireEvent.click(await screen.findByRole("button", { name: "Off" }));
    await screen.findByText(/Off for this nomination/);
    fireEvent.click(screen.getByRole("button", { name: "Use show (off)" }));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(entity, null));
  });

  it("is admins only: a podcast manager does not see it", async () => {
    await renderWithHub(<OverviewSection onGoToSection={noop} />, { kind: "nomination", viewer: "manager" });
    await screen.findByText("Momentum");
    expect(screen.queryByRole("heading", { name: "Pledging" })).not.toBeInTheDocument();
  });
});
