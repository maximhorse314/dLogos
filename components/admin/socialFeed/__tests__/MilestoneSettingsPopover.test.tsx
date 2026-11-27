// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MilestoneSettingsPopover } from "../MilestoneSettingsPopover";

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { milestoneStart: 300, milestoneInterval: 150 } }) })) as any;
});

describe("MilestoneSettingsPopover", () => {
  it("saves updated milestone settings", async () => {
    const onSaved = jest.fn();
    render(<MilestoneSettingsPopover podcastSlug="jre" xHandle="saylor" token="tok" config={{ milestoneStart: 200, milestoneInterval: 100 }} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /milestones/i }));
    fireEvent.change(await screen.findByLabelText(/first milestone/i), { target: { value: "300" } });
    fireEvent.change(screen.getByLabelText(/interval/i), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ milestoneStart: 300, milestoneInterval: 150 }));
  });
});