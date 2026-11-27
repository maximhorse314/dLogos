import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { SectionEditorCard } from "../SectionEditorCard";
import type { ManageSection, ModalContext } from "@/components/admin/manage/types";
import { makeTaxonomyReview } from "../TaxonomyReview";

// PasteFromAIPanel imports useAccessToken which pulls in Supabase at module load time.
jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: null }),
}));

const ctx: ModalContext = { podcast_id: "p1", podcast_name: "Pod" };

// An opened panel scrolls itself into view, which jsdom does not implement.
beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

// SectionCardReview uses AccordionPrimitive.Item which requires an Accordion.Root context.
function withAccordion(ui: React.ReactNode) {
  return (
    <AccordionPrimitive.Root type="multiple" value={["catalysts"]}>
      {ui}
    </AccordionPrimitive.Root>
  );
}

function makeSection(over: Partial<ManageSection> = {}): ManageSection {
  return {
    id: "catalysts",
    label: "Key Catalysts",
    surface: "nomination",
    save: { attributable: true },
    review: {
      Component: ({ items }: { items: unknown[] }) => <div data-testid="review-body">{items.length} rows</div>,
      addActions: [{ label: "Add catalyst", apply: (cur) => [...cur, {}] }],
    },
    ...over,
  } as ManageSection;
}

test("renders the section label as a plain (non-editable) title", () => {
  render(withAccordion(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  ));
  expect(screen.getByText("Key Catalysts")).toBeInTheDocument();
  // No editable title input:
  expect(screen.queryByRole("textbox", { name: /title|heading/i })).not.toBeInTheDocument();
});

test("renders the add-action button and the review body when ready", () => {
  render(withAccordion(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[{}, {}]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  ));
  expect(screen.getByRole("button", { name: "Add catalyst" })).toBeInTheDocument();
  expect(screen.getByTestId("review-body")).toHaveTextContent("2 rows");
});

test("shows the 'Post as @dlogosxyz' toggle only when attributable", () => {
  render(withAccordion(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready"
      attributable postAsDlogos onPostAsDlogosChange={jest.fn()} />,
  ));
  expect(screen.getByText(/Post as @dlogosxyz/i)).toBeInTheDocument();
});

test("does NOT show the 'Post as @dlogosxyz' toggle when attributable is omitted", () => {
  render(withAccordion(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  ));
  expect(screen.queryByText(/Post as @dlogosxyz/i)).not.toBeInTheDocument();
});

test("shows the Paste-from popover only when the section has an AI prompt key", () => {
  const withAi = makeSection({ ai: { promptKey: "nomination.catalysts", variables: () => ({}) } });
  render(withAccordion(
    <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  ));
  expect(screen.getByRole("button", { name: /paste from/i })).toBeInTheDocument();
});

test("Paste from AI expands a panel inside the card, and toggles closed", () => {
  const withAi = makeSection({ ai: { promptKey: "nomination.catalysts", variables: () => ({}) } });
  render(withAccordion(
    <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  ));
  const toggle = screen.getByRole("button", { name: /paste from ai/i });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByPlaceholderText(/paste the model's json/i)).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.queryByPlaceholderText(/paste the model's json/i)).not.toBeInTheDocument();
});

describe("Paste from AI copies the prompt in the click, before the panel opens", () => {
  const withAi = makeSection({ ai: { promptKey: "nomination.catalysts", variables: () => ({}) } });
  const stored = { system_prompt: "You research {{nomineeName}}.", user_prompt: "List catalysts." };
  const write = jest.fn().mockResolvedValue(undefined);
  const items: unknown[] = [];

  beforeEach(() => {
    write.mockClear();
    items.length = 0;
    // A ClipboardItem that records what it was given, so the test can resolve its blob.
    (window as unknown as { ClipboardItem: unknown }).ClipboardItem = class {
      constructor(data: Record<string, Promise<Blob>>) { items.push(data); }
    };
    Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true });
  });
  afterEach(() => {
    delete (window as unknown as { ClipboardItem?: unknown }).ClipboardItem;
  });

  test("the clipboard write starts synchronously in the click (Safari needs the user activation)", async () => {
    render(withAccordion(
      <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
        ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" promptStored={stored} />,
    ));
    fireEvent.click(screen.getByRole("button", { name: /paste from ai/i }));
    // No await between the click and this assertion: the write already started.
    expect(write).toHaveBeenCalledTimes(1);
    // The copy settles (and sets its state) while the blob resolves: inside act.
    let blob!: Blob;
    await act(async () => {
      blob = await (items[0] as Record<string, Promise<Blob>>)["text/plain"];
    });
    // jsdom's Blob has no .text(); read it the old way.
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toContain("List catalysts.");
    expect(await screen.findByText(/prompt copied/i)).toBeInTheDocument();
  });

  test("closing the panel does not copy again", async () => {
    render(withAccordion(
      <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
        ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" promptStored={stored} />,
    ));
    const toggle = screen.getByRole("button", { name: /paste from ai/i });
    fireEvent.click(toggle);
    expect(await screen.findByText(/prompt copied/i)).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(write).toHaveBeenCalledTimes(1);
  });

  test("with no prompt configured, nothing is written and the panel says so", () => {
    render(withAccordion(
      <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
        ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
    ));
    fireEvent.click(screen.getByRole("button", { name: /paste from ai/i }));
    expect(write).not.toHaveBeenCalled();
    expect(screen.getByText(/no prompt is configured/i)).toBeInTheDocument();
  });
});

describe("taxonomy sections", () => {
  const { TaxonomyReview, TaxonomyPanels } = makeTaxonomyReview("podcast");
  const taxonomy = makeSection({
    id: "categories",
    label: "Categories & Tags",
    review: { Component: TaxonomyReview as never, singleItem: true, panels: TaxonomyPanels as never },
  });
  const value = [{ categories: [], tags: ["AI Safety"] }];

  test("separate Add category and Add tags buttons, each expanding its own panel", () => {
    const onChange = jest.fn();
    render(withAccordion(
      <SectionEditorCard section={taxonomy} value="catalysts" items={value} onChange={onChange}
        ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
    ));
    fireEvent.click(screen.getByRole("button", { name: "Add tags" }));
    const input = screen.getByRole("textbox", { name: "Add tag" });
    fireEvent.change(input, { target: { value: "Longevity" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith([{ categories: [], tags: ["AI Safety", "Longevity"] }]);

    // One panel at a time: opening categories closes tags.
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect(screen.queryByRole("textbox", { name: "Add tag" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search categories" })).toBeInTheDocument();
  });

  test("a tags-only surface has no Add category", () => {
    const tagsOnly = makeTaxonomyReview("nomination");
    render(withAccordion(
      <SectionEditorCard
        section={makeSection({ review: { Component: tagsOnly.TaxonomyReview as never, singleItem: true, panels: tagsOnly.TaxonomyPanels as never } })}
        value="catalysts" items={value} onChange={jest.fn()} ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
    ));
    expect(screen.getByRole("button", { name: "Add tags" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add category" })).not.toBeInTheDocument();
  });
});
