// Test: PageLayoutCard renders correctly and fires handlers.
import { render, screen, fireEvent } from "@testing-library/react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import React from "react";
import { PageLayoutCard } from "../PageLayoutCard";
import { buildLayoutRows } from "../pageLayout";

// Provide the full lib/nomination/sections mock so SECTION_LABELS, PINNED,
// HIDDEN_FROM_LAYOUT etc. resolve from the manifest.
jest.mock("@/lib/nomination/sections", () => {
  const MANIFEST = [
    { id: "topics_carousel", label: "Topics carousel",   defaultVisible: false, order: 1, pinned: true },
    { id: "stats",           label: "Stats card",         defaultVisible: false, order: 2, pinned: true },
    { id: "activity_chiron", label: "Activity feed",      defaultVisible: true,  order: 3, pinned: true },
    { id: "context",         label: "Context",            defaultVisible: true,  order: 4 },
    { id: "saying",          label: "Saying",             defaultVisible: true,  order: 5, hiddenFromLayout: true },
    { id: "share",           label: "Share",              defaultVisible: false, order: 6 },
  ];
  const SECTION_LABELS = Object.fromEntries(MANIFEST.map((e) => [e.id, e.label]));
  return {
    NOMINATION_SECTION_MANIFEST: MANIFEST,
    SECTION_LABELS,
    DEFAULT_ACTIVITY_FEED_SPEED: 30,
    MANAGE_CONTENT_SECTION_IDS: [],
  };
});

// Wrap in an open Accordion so AccordionPrimitive.Content renders.
function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <AccordionPrimitive.Root type="multiple" value={["page_layout"]}>
      {children}
    </AccordionPrimitive.Root>
  );
}

describe("PageLayoutCard", () => {
  const rows = buildLayoutRows(null);

  it("renders the hide-page toggle", () => {
    const onHiddenChange = jest.fn();
    render(
      <Wrapper>
        <PageLayoutCard
          rows={rows}
          hidden={false}
          activitySpeed={30}
          onToggle={jest.fn()}
          onReorder={jest.fn()}
          onHiddenChange={onHiddenChange}
          onActivitySpeedChange={jest.fn()}
          onTitleChange={jest.fn()}
          onSubtitleChange={jest.fn()}
        />
      </Wrapper>,
    );
    expect(screen.getByText("Hide this page")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /hide this page/i })).toBeInTheDocument();
  });

  it("renders a drag handle for reorderable rows but not for pinned rows", () => {
    render(
      <Wrapper>
        <PageLayoutCard
          rows={rows}
          hidden={false}
          activitySpeed={30}
          onToggle={jest.fn()}
          onReorder={jest.fn()}
          onHiddenChange={jest.fn()}
          onActivitySpeedChange={jest.fn()}
          onTitleChange={jest.fn()}
          onSubtitleChange={jest.fn()}
        />
      </Wrapper>,
    );
    // "Context" and "Share" are non-pinned → draggable (grip handle button).
    expect(screen.getByRole("button", { name: /drag to reorder context/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /drag to reorder share/i })).toBeInTheDocument();
    // "Activity feed" is pinned → no drag handle button.
    expect(
      screen.queryByRole("button", { name: /drag to reorder activity feed/i }),
    ).not.toBeInTheDocument();
  });

  it("toggling a visibility switch calls onToggle", () => {
    const onToggle = jest.fn();
    render(
      <Wrapper>
        <PageLayoutCard
          rows={rows}
          hidden={false}
          activitySpeed={30}
          onToggle={onToggle}
          onReorder={jest.fn()}
          onHiddenChange={jest.fn()}
          onActivitySpeedChange={jest.fn()}
          onTitleChange={jest.fn()}
          onSubtitleChange={jest.fn()}
        />
      </Wrapper>,
    );
    // Toggle the "Share" section visibility.
    const shareToggle = screen.getByRole("switch", { name: /toggle share visibility/i });
    fireEvent.click(shareToggle);
    expect(onToggle).toHaveBeenCalledWith("share", expect.any(Boolean));
  });

  it("does not render the hiddenFromLayout 'saying' row", () => {
    render(
      <Wrapper>
        <PageLayoutCard
          rows={rows}
          hidden={false}
          activitySpeed={30}
          onToggle={jest.fn()}
          onReorder={jest.fn()}
          onHiddenChange={jest.fn()}
          onActivitySpeedChange={jest.fn()}
          onTitleChange={jest.fn()}
          onSubtitleChange={jest.fn()}
        />
      </Wrapper>,
    );
    // "Saying" is hiddenFromLayout — should not appear in the list.
    expect(screen.queryByText("Saying")).not.toBeInTheDocument();
  });
});
