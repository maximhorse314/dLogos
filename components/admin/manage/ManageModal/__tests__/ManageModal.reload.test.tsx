// Test: ManageModal reloads on close after a successful save, and does NOT
// reload when closing without saving. Mirrors the SeedingModal pattern.
//
// JSDOM 26 locks window.location as non-configurable, so we can't spy on
// window.location.reload directly. Instead we verify the reload branch is
// taken by confirming onClose is NOT called when a save succeeded (the code
// calls window.location.reload() instead of onClose()), and onClose IS called
// when no save occurred or when all saves failed.
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { ManageModal } from "../ManageModal";

// ── mocks ──────────────────────────────────────────────────────────────────

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));

jest.mock("@/components/admin/sections/registry/nomination", () => ({
  NOMINATION_SECTIONS: [
    {
      id: "why_this_matters",
      label: "Why This Matters",
      surface: "nomination",
      disabled: false,
      manage: { loadRows: async () => [] },
      save: { target: "nomination_metadata", attributable: false },
      review: {
        Component: () => <div data-testid="section-body" />,
        addActions: [],
      },
    },
  ],
}));

jest.mock("@/lib/nomination/sections", () => ({
  MANAGE_CONTENT_SECTION_IDS: ["why_this_matters"],
  NOMINATION_SECTION_MANIFEST: [],
  SECTION_LABELS: {},
  DEFAULT_ACTIVITY_FEED_SPEED: 30,
}));

jest.mock("@/components/admin/manage/setups/EpisodeSearchPicker", () => ({
  EpisodeSearchPicker: () => null,
}));
jest.mock("@/components/nomination/sectionTitleHelpers", () => ({
  applySectionTitle: (_cfg: unknown, _id: string, v: string | null) => ({ sections: [] }),
  applySectionSubtitle: (_cfg: unknown, _id: string, v: string | null) => ({ sections: [] }),
}));

// ── useSectionSaves mock — configurable per test ────────────────────────────

let mockSavesState = {
  submit: jest.fn(async () => {}),
  statusBySection: {} as Record<string, { status: string }>,
  isSaving: false,
  allDone: false,
  reset: jest.fn(),
};

jest.mock("@/hooks/queries/useSectionSaves", () => ({
  useSectionSaves: () => mockSavesState,
}));

// ── helpers ─────────────────────────────────────────────────────────────────

const wrapper = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
);

// The footer secondary button has visible text "Close" (not just aria-label).
// The X icon button has aria-label="Close" but no visible text, so
// getByRole("button", { name: "Close" }) with exact match selects the footer button.
const getCloseButton = () =>
  screen.getAllByRole("button", { name: /^close$/i }).find(
    (btn) => btn.textContent?.trim() === "Close",
  ) ?? screen.getByRole("button", { name: /^close$/i });

beforeEach(() => {
  mockSavesState = {
    submit: jest.fn(async () => {}),
    statusBySection: {},
    isSaving: false,
    allDone: false,
    reset: jest.fn(),
  };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { page_config: null } }),
  }) as jest.Mock;
});

// ── tests ────────────────────────────────────────────────────────────────────

it("calls onClose when closing without saving (no reload)", async () => {
  const onClose = jest.fn();
  render(wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />));
  await waitFor(() => getCloseButton());

  await userEvent.click(getCloseButton());

  // Without a successful save, onClose is called directly (no reload branch).
  expect(onClose).toHaveBeenCalled();
});

it("does NOT call onClose when closing after a successful save — reload branch taken (noop section)", async () => {
  // JSDOM 26 can't spy on window.location.reload, so we verify the reload branch
  // indirectly: when savedSuccessfullyRef is true, handleClose calls reload() not onClose().
  // Suppress the jsdom "not implemented" warning from the actual reload() call.
  const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  const onClose = jest.fn();
  const { rerender } = render(
    wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
  );
  await waitFor(() => getCloseButton());

  // Simulate allDone = true with a noop section (save succeeded, nothing to write)
  await act(async () => {
    mockSavesState = {
      ...mockSavesState,
      allDone: true,
      statusBySection: { why_this_matters: { status: "noop" } },
    };
    rerender(
      wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
    );
  });

  await userEvent.click(getCloseButton());

  // onClose must NOT be called — the reload branch was taken instead.
  expect(onClose).not.toHaveBeenCalled();
  consoleSpy.mockRestore();
});

it("does NOT call onClose when closing after a succeeded section save — reload branch taken", async () => {
  const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  const onClose = jest.fn();
  const { rerender } = render(
    wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
  );
  await waitFor(() => getCloseButton());

  // Simulate allDone = true with a succeeded section
  await act(async () => {
    mockSavesState = {
      ...mockSavesState,
      allDone: true,
      statusBySection: { page_config: { status: "succeeded" } },
    };
    rerender(
      wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
    );
  });

  await userEvent.click(getCloseButton());

  expect(onClose).not.toHaveBeenCalled();
  consoleSpy.mockRestore();
});

it("calls onClose when all saves failed (no reload)", async () => {
  const onClose = jest.fn();
  const { rerender } = render(
    wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
  );
  await waitFor(() => getCloseButton());

  // All sections failed — no successful saves
  await act(async () => {
    mockSavesState = {
      ...mockSavesState,
      allDone: true,
      statusBySection: { why_this_matters: { status: "failed" } },
    };
    rerender(
      wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={onClose} />),
    );
  });

  await userEvent.click(getCloseButton());

  // All failed = no successful saves → call onClose, not reload
  expect(onClose).toHaveBeenCalled();
});
