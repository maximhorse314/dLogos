import React from "react";
import { render, screen, within } from "@testing-library/react";
import { EditPageLayoutModal } from "../EditPageLayoutModal";

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "test-token" }),
}));

jest.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: jest.fn() }),
}));

function switchForSection(label: string): HTMLElement {
  const row = screen.getByText(label).closest("div");
  if (!row) throw new Error(`row not found for ${label}`);
  return within(row).getByRole("switch");
}

describe("EditPageLayoutModal — missing-section visibility (V3)", () => {
  it("shows community_highlights OFF when it is absent from the saved config (matches DB-derived page state)", () => {
    // Saved config predates the community_highlights section — it is NOT present.
    const podcast = {
      id: "pod-1",
      name: "My Pod",
      page_config: {
        page_variant: "v3",
        sections: [
          { id: "guest_suggestions", order: 1, visible: true },
          { id: "topics_questions", order: 2, visible: true },
        ],
      },
    } as any;

    render(
      <EditPageLayoutModal
        open
        onOpenChange={() => {}}
        podcast={podcast}
        pageVariant="v3"
      />
    );

    // The canonical default for community_highlights is visible:false, so the
    // dialog must show it OFF — not a fabricated ON.
    expect(switchForSection("Community Highlights")).not.toBeChecked();
    // Sanity: a default-visible section absent from config still shows ON.
    expect(switchForSection("Guest Nominations")).toBeChecked();
  });

  it("honors an explicit visible:false saved for community_highlights", () => {
    const podcast = {
      id: "pod-1",
      name: "My Pod",
      page_config: {
        page_variant: "v3",
        sections: [
          { id: "guest_suggestions", order: 1, visible: true },
          { id: "community_highlights", order: 3, visible: false },
        ],
      },
    } as any;

    render(
      <EditPageLayoutModal
        open
        onOpenChange={() => {}}
        podcast={podcast}
        pageVariant="v3"
      />
    );

    expect(switchForSection("Community Highlights")).not.toBeChecked();
  });
});
