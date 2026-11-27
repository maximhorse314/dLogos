// Reopening the legacy SeedNominationModal starts a fresh run: step 1, every
// section selected, force-regenerate off. Pins the reset-on-open behaviour.

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SeedNominationModal } from "@/components/admin/SeedNominationModal/SeedNominationModal";

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));
jest.mock("@/components/ui/use-toast", () => ({ toast: jest.fn() }));
// The real toggle fetches the dLogos account through SWR; not under test here.
jest.mock("@/components/admin/PostAsDlogosToggle", () => ({ PostAsDlogosToggle: () => null }));

const props = {
  onOpenChange: jest.fn(),
  podcastId: "p1",
  podcastName: "Test Podcast",
  xHandle: "@jd",
};

describe("SeedNominationModal reset on open", () => {
  beforeEach(() => {
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { skipped: true, items_skipped: 1 } }),
    });
  });

  it("starts at step 1 with every section selected", () => {
    render(<SeedNominationModal {...props} open />);
    expect(screen.getByText(/Select sections to seed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate 6 sections/ })).toBeInTheDocument();
  });

  it("clears the previous run's step, selection and force flag when reopened", async () => {
    const { rerender } = render(<SeedNominationModal {...props} open />);

    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: /Generate 5 sections/ })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Generate 5 sections/ }));
    });
    expect(screen.getByRole("button", { name: /Save 0 sections/ })).toBeInTheDocument();

    rerender(<SeedNominationModal {...props} open={false} />);
    rerender(<SeedNominationModal {...props} open />);

    expect(screen.getByText(/Select sections to seed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate 6 sections/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("keeps the run when the parent re-renders without closing", async () => {
    const { rerender } = render(<SeedNominationModal {...props} open />);
    fireEvent.click(screen.getByRole("button", { name: "Updates" }));
    rerender(<SeedNominationModal {...props} open podcastName="Renamed" />);
    expect(screen.getByRole("button", { name: /Generate 5 sections/ })).toBeInTheDocument();
  });
});
