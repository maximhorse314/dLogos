import { act, fireEvent, render, screen } from "@testing-library/react";
import { CATALYST_TAG_EMPTY, CATALYST_TAG_EMPTY_ADD, CATALYST_TAG_HINT, CatalystTagRow, formatFollowers } from "../CatalystTagRow";
import { CATALYST_TAGS_SHOWN } from "@/constants/catalystResearch";
import type { TagCatalyst } from "@/lib/nominate/liveData";

const pete: TagCatalyst = {
  id: "c1",
  name: "Pete Rizzo",
  handle: "pete_rizzo_",
  imageUrl: "",
  bio: "Editor at Bitcoin Magazine.",
  followers: 180_000,
  descriptor: "Bitcoin journalist",
  reason: "Has covered Saylor's treasury strategy for years.",
  profileSlug: "pete-rizzo",
};

describe("CatalystTagRow", () => {
  // Same height as the research placeholders (three slots), so nothing under the row moves.
  it("keeps the row with nobody to tag, and says what the fan can still do", () => {
    const { container } = render(<CatalystTagRow catalysts={[]} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    expect(screen.getByRole("group", { name: "Tag key catalysts" })).toBeInTheDocument();
    expect(screen.getByText(CATALYST_TAG_EMPTY)).toBeInTheDocument();
    expect(screen.queryByText(CATALYST_TAG_EMPTY_ADD)).not.toBeInTheDocument();
    expect(container.querySelectorAll("[aria-hidden=true]")).toHaveLength(3);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("holds the space while research runs", () => {
    render(<CatalystTagRow catalysts={[]} taggedIds={new Set()} onToggle={() => {}} researching />);
    expect(screen.getByText("Finding people you could tag")).toBeInTheDocument();
  });

  // Ankit, 2026-09-29: the line sits under the "Tag key catalysts" label, above the pills.
  it("says under the label, above the pills, what one catalyst's share can do", () => {
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    const hint = screen.getByText(CATALYST_TAG_HINT);
    const label = screen.getByText("Tag key catalysts");
    const pill = screen.getByRole("button", { name: "@pete_rizzo_" });
    expect(label.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hint.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(CATALYST_TAG_HINT).toBe("One catalyst sharing can exponentially increase visibility!");
  });

  it("offers at most the shown cap, in the order given", () => {
    const many = Array.from({ length: CATALYST_TAGS_SHOWN + 2 }, (_, i) => ({ ...pete, id: `c${i}`, handle: `h${i}` }));
    render(<CatalystTagRow catalysts={many} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    const pills = screen.getAllByRole("button");
    expect(pills).toHaveLength(CATALYST_TAGS_SHOWN);
    expect(pills[0]).toHaveTextContent("@h0");
  });

  it("toggles a tag on click", () => {
    const onToggle = jest.fn();
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set(["c1"])} onToggle={onToggle} researching={false} />);
    const pill = screen.getByRole("button", { name: "@pete_rizzo_" });
    expect(pill).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pill);
    expect(onToggle).toHaveBeenCalledWith("c1");
  });

  it("shows who they are and why on keyboard focus", () => {
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={() => {}} researching={false} />);
    fireEvent.focus(screen.getByRole("button", { name: "@pete_rizzo_" }));
    expect(screen.getByText("Has covered Saylor's treasury strategy for years.")).toBeInTheDocument();
    expect(screen.getByText("Editor at Bitcoin Magazine.")).toBeInTheDocument();
    expect(screen.getByText(/180k followers/)).toBeInTheDocument();
  });

  it("a press-and-hold opens the card without toggling the tag", () => {
    jest.useFakeTimers();
    const onToggle = jest.fn();
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={onToggle} researching={false} />);
    const pill = screen.getByRole("button", { name: "@pete_rizzo_" });
    fireEvent.pointerDown(pill, { pointerType: "touch" });
    act(() => { jest.advanceTimersByTime(500); });
    fireEvent.pointerUp(pill, { pointerType: "touch" });
    fireEvent.click(pill);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByText("Bitcoin journalist")).toBeInTheDocument();
    jest.useRealTimers();
  });
});

describe("formatFollowers", () => {
  it.each([[950, "950"], [12_400, "12.4k"], [180_000, "180k"], [1_250_000, "1.3M"], [24_000_000, "24M"]])(
    "%d -> %s",
    (n, want) => expect(formatFollowers(n)).toBe(want),
  );

  it("puts the + across from the label, and with it shows the row even when nobody is listed", () => {
    const add = <button type="button">Add someone to tag</button>;
    const { rerender } = render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set()} onToggle={() => {}} researching={false} add={add} />);
    const label = screen.getByText("Tag key catalysts");
    expect(label.compareDocumentPosition(screen.getByRole("button", { name: "Add someone to tag" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add someone to tag" }).compareDocumentPosition(screen.getByRole("button", { name: "@pete_rizzo_" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    rerender(<CatalystTagRow catalysts={[]} taggedIds={new Set()} onToggle={() => {}} researching={false} add={add} />);
    expect(screen.getByText(CATALYST_TAG_EMPTY_ADD)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add someone to tag" })).toBeInTheDocument();
  });

  it("marks a pill still being added", () => {
    render(<CatalystTagRow catalysts={[pete]} taggedIds={new Set(["c1"])} onToggle={() => {}} researching={false} pendingIds={new Set(["c1"])} />);
    expect(screen.getByRole("button", { name: "@pete_rizzo_" })).toHaveAttribute("data-pending", "true");
  });
});
