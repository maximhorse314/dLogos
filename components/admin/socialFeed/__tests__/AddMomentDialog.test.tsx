// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AddMomentDialog } from "../AddMomentDialog";

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { id: "m-1" } }) })) as any;
});

describe("AddMomentDialog", () => {
  it("submits a generic moment", async () => {
    const onCreated = jest.fn();
    render(<AddMomentDialog open podcastSlug="jre" xHandle="saylor" token="tok" onOpenChange={jest.fn()} onCreated={onCreated} />);
    fireEvent.click(screen.getByRole("button", { name: /announcement/i }));
    fireEvent.change(screen.getByLabelText(/headline/i), { target: { value: "Sponsor joined" } });
    fireEvent.change(screen.getByLabelText(/body/i), { target: { value: "Acme is in." } });
    fireEvent.click(screen.getByRole("button", { name: /^add moment$/i }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const call = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(call[1].body)).toMatchObject({ momentType: "generic", headline: "Sponsor joined", body: "Acme is in." });
  });
});