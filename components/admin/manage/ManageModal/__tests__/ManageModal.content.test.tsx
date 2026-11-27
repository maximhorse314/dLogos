import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { ManageModal } from "../ManageModal";

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));
// loadRows resolves one existing row per content section.
jest.mock("@/components/admin/sections/registry/nomination", () => ({
  NOMINATION_SECTIONS: [
    {
      id: "updates", label: "Updates", surface: "nomination", disabled: false,
      manage: { loadRows: async () => [{ id: "u1", title: "Hello", content: "World" }] },
      save: { target: "updates", attributable: true },
      review: { Component: ({ items }: { items: unknown[] }) => <div data-testid="rows">{items.length}</div>, addActions: [] },
    },
    // Deliberately NOT in the mocked MANAGE_CONTENT_SECTION_IDS/manifest below —
    // this is the shape of nomination_tags, a content section with no independent
    // page_config visibility toggle. useManageDrafts must surface it anyway.
    {
      id: "nomination_tags", label: "Tags", surface: "nomination", disabled: false,
      manage: { loadRows: async () => [{ categories: [], tags: ["ai"] }] },
      save: { attributable: false },
      review: { Component: () => <div data-testid="tags-rows" />, singleItem: true },
    },
  ],
}));
jest.mock("@/lib/nomination/sections", () => ({
  MANAGE_CONTENT_SECTION_IDS: ["updates"],
  NOMINATION_SECTION_MANIFEST: [],
  SECTION_LABELS: {},
  DEFAULT_ACTIVITY_FEED_SPEED: 30,
}));

// Stub heavy deps that pull in Supabase / auth at module load time
jest.mock("@/components/admin/manage/setups/EpisodeSearchPicker", () => ({
  EpisodeSearchPicker: () => null,
}));
jest.mock("@/components/nomination/sectionTitleHelpers", () => ({
  applySectionTitle: (_cfg: unknown, _id: string, v: string | null) => ({ sections: [] }),
  applySectionSubtitle: (_cfg: unknown, _id: string, v: string | null) => ({ sections: [] }),
}));

const wrapper = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
);

beforeEach(() => {
  // Mock the metadata GET that useManageDrafts fires on open.
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { page_config: null } }),
  }) as jest.Mock;
});

it("loads existing rows into a content card", async () => {
  render(wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={() => {}} />));
  // Cards stay collapsed after load — expand this one to see its rows.
  await waitFor(() => expect(screen.getByText("Updates")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Updates" }));
  await waitFor(() => expect(screen.getByTestId("rows")).toHaveTextContent("1"));
});

it("surfaces nomination_tags even though it has no manifest/page_config entry", async () => {
  render(wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={() => {}} />));
  await waitFor(() => expect(screen.getByText("Tags")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Tags" }));
  await waitFor(() => expect(screen.getByTestId("tags-rows")).toBeInTheDocument());
});
