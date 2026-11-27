// Test: section card title is now the plain section.label (not editable via the card).
// Title/subtitle editing via the layout card's pencil is Task 8.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { ManageModal } from "../ManageModal";

// ── mocks ──────────────────────────────────────────────────────────────────

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));

// A single content section whose manageSectionId matches the manifest entry below.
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

// lib/nomination/sections mock: provide all named exports consumed by ManageModal,
// useManageDrafts, and PageLayoutCard.
jest.mock("@/lib/nomination/sections", () => ({
  MANAGE_CONTENT_SECTION_IDS: ["why_this_matters"],
  NOMINATION_SECTION_MANIFEST: [
    {
      id: "context",
      label: "Context (Why it matters)",
      defaultVisible: true,
      order: 5,
      defaultTitle: "The Case for This Conversation",
      manageSectionId: "why_this_matters",
    },
  ],
  SECTION_LABELS: { context: "Context (Why it matters)" },
  DEFAULT_ACTIVITY_FEED_SPEED: 30,
}));

// Stub heavy deps
jest.mock("@/components/admin/manage/setups/EpisodeSearchPicker", () => ({
  EpisodeSearchPicker: () => null,
}));
jest.mock("@/components/nomination/sectionTitleHelpers", () => ({
  applySectionTitle: (_cfg: unknown, _id: string, v: string | null) => ({
    sections: [{ id: "context", visible: true, order: 5, ...(v ? { title: v } : {}) }],
  }),
  applySectionSubtitle: (_cfg: unknown, _id: string, v: string | null) => ({
    sections: [{ id: "context", visible: true, order: 5, ...(v ? { subtitle: v } : {}) }],
  }),
}));

const submit = jest.fn(async () => {});
jest.mock("@/hooks/queries/useSectionSaves", () => ({
  useSectionSaves: () => ({
    submit,
    statusBySection: {},
    isSaving: false,
    allDone: false,
    reset: () => {},
  }),
}));

// ── helpers ─────────────────────────────────────────────────────────────────

const wrapper = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
);

beforeEach(() => {
  submit.mockClear();
  // Mock the metadata GET that useManageDrafts fires on open.
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { page_config: null } }),
  }) as jest.Mock;
});

// ── test ─────────────────────────────────────────────────────────────────────

it("renders the section label as a plain (non-editable) card title", async () => {
  render(
    wrapper(
      <ManageModal
        context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }}
        onClose={() => {}}
      />,
    ),
  );

  // Wait for the (collapsed) card to appear, then expand it to reach its body.
  await waitFor(() => expect(screen.getByText("Why This Matters")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Why This Matters" }));
  await waitFor(() => expect(screen.getByTestId("section-body")).toBeInTheDocument());

  // The card title is the section.label — plain text, not an editable input.
  expect(screen.getByText("Why This Matters")).toBeInTheDocument();
  // No editable input with the manifest's defaultTitle placeholder:
  expect(screen.queryByPlaceholderText("The Case for This Conversation")).not.toBeInTheDocument();
});
