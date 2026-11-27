import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  RecentVotesList,
  SUPPORTERS_ROTATE_MS,
  SUPPORTERS_SLIDE_MS,
  supporterDetail,
} from "../RecentVotesList";
import type { SupporterRow, SupporterSort } from "@/lib/nomination/supporterRows";

/**
 * The vote card's supporters list: the rail's sort control moved into it, the title names the
 * order, and three rows show while the rest rotate up through them. The rotation is the part a
 * screenshot cannot check, so most of this pins its rules: a timer (never rAF), one row per
 * tick, a hold under the pointer or focus, none under reduced motion, none at three rows or
 * fewer, and a reset to the top when the order changes.
 */

// jsdom has no PointerEvent, so fireEvent would drop `pointerType`. A minimal one keeps it.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventWithType extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "";
    }
  }
  (window as unknown as { PointerEvent: typeof PointerEventWithType }).PointerEvent = PointerEventWithType;
}

let reducedMotion = false;
beforeEach(() => {
  reducedMotion = false;
  jest.useFakeTimers();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
      onchange: null,
    }),
  });
});
afterEach(() => {
  jest.useRealTimers();
});

const row = (i: number, over: Partial<SupporterRow> = {}): SupporterRow => ({
  key: `profile:${i}`,
  displayName: `Fan ${i}`,
  avatarUrl: undefined,
  comment: null,
  time: "2026-09-20T00:00:00.000Z",
  boostCents: 0,
  pledgeCents: 0,
  kind: "voter",
  signatureNumber: 100 - i,
  ...over,
});
const six = Array.from({ length: 6 }, (_, i) => row(i + 1));

function renderList(
  props: Partial<React.ComponentProps<typeof RecentVotesList>> = {},
) {
  const onSortChange = jest.fn();
  const onSeeAll = jest.fn();
  const utils = render(
    <RecentVotesList
      rows={six}
      sort="recent"
      onSortChange={onSortChange}
      showBackers={false}
      totalCount={1049}
      onSeeAll={onSeeAll}
      {...props}
    />,
  );
  return { ...utils, onSortChange, onSeeAll };
}

const track = (c: HTMLElement) => c.querySelector("ul") as HTMLUListElement;
const tick = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe("RecentVotesList: the order control and the title", () => {
  it.each<[SupporterSort, string]>([
    ["recent", "Recent votes"],
    ["boosters", "Top boosters"],
    ["pledgers", "Top backers"],
  ])("titles the %s order %s", (sort, title) => {
    renderList({ sort, showBackers: true, rows: six.map((r) => ({ ...r, boostCents: 500, pledgeCents: 1000 })) });
    // The option of the same name is in the select; the title is the paragraph.
    expect(screen.getByText(title, { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: title })).toBeInTheDocument();
  });

  it("offers Top backers only where pledging is on", () => {
    const { unmount } = renderList({ showBackers: false });
    const select = screen.getByTestId("supporters-sort");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Recent", "Top boosters"]);
    unmount();
    renderList({ showBackers: true });
    expect(
      within(screen.getByTestId("supporters-sort")).getAllByRole("option").map((o) => o.textContent),
    ).toEqual(["Recent", "Top boosters", "Top backers"]);
  });

  it("is a native select labelled for what it orders, and reports the choice", () => {
    const { onSortChange } = renderList({ showBackers: true });
    const select = screen.getByRole("combobox", { name: "Order supporters by" });
    expect(select.tagName).toBe("SELECT");
    fireEvent.change(select, { target: { value: "pledgers" } });
    expect(onSortChange).toHaveBeenCalledWith("pledgers");
  });

  it("keeps the header and says so when a money order has nobody in it", () => {
    renderList({ sort: "boosters", rows: [] });
    expect(screen.getByText("Top boosters", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("No boosters yet.")).toBeInTheDocument();
    expect(screen.getByTestId("supporters-sort")).toBeInTheDocument();
  });

  it("renders nothing before anyone public has supported", () => {
    const { container } = renderList({ rows: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("links to every vote", () => {
    const { onSeeAll } = renderList();
    fireEvent.click(screen.getByRole("button", { name: /See all 1,049 votes/ }));
    expect(onSeeAll).toHaveBeenCalled();
  });
});

describe("RecentVotesList: each row's line suits the order", () => {
  const backer = row(1, { signatureNumber: 42, boostCents: 2500, pledgeCents: 50000 });

  it("states the vote on the recent list, the boost and the pledge on theirs", () => {
    expect(supporterDetail(backer, "recent", true)).toBe("Voter #42");
    expect(supporterDetail(backer, "boosters", true)).toBe("$25 boosted");
    expect(supporterDetail(backer, "pledgers", true)).toBe("$500 pledged");
  });

  it("shows what a supporter gave when no vote of theirs is on the list", () => {
    expect(supporterDetail(row(2, { signatureNumber: null, boostCents: 500 }), "recent", false)).toBe("$5 boosted");
    // Pledged money is only stated where pledging is on.
    expect(supporterDetail(row(3, { signatureNumber: null, pledgeCents: 900 }), "recent", false)).toBeNull();
  });

  it("renders the line in the row", () => {
    renderList({ rows: [row(1, { signatureNumber: 42 })] });
    expect(screen.getByText("Voter #42")).toBeInTheDocument();
    expect(screen.getByText("Fan 1")).toBeInTheDocument();
  });

  it("never gives a nameless supporter an avatar or invented initials", () => {
    const { container } = renderList({ rows: [row(1, { displayName: "Anonymous", avatarUrl: "https://example.com/a.png" })] });
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("?")).toBeInTheDocument();
  });
});

describe("RecentVotesList: the rotation", () => {
  it("shows three rows at a fixed height and keeps the whole list in a stable order", () => {
    const { container } = renderList();
    const viewport = track(container).parentElement as HTMLElement;
    expect(viewport.style.height).toBe("148px");
    // Every real row is in the DOM, in order; the copies that let it wrap are hidden from AT.
    const names = (sel: string) =>
      Array.from(container.querySelectorAll(sel)).map((li) => li.textContent?.match(/Fan \d/)?.[0]);
    expect(names("li[data-supporter-row='row']")).toEqual(["Fan 1", "Fan 2", "Fan 3", "Fan 4", "Fan 5", "Fan 6"]);
    expect(names("li[data-supporter-row='clone']")).toEqual(["Fan 1", "Fan 2", "Fan 3"]);
    const copies = container.querySelectorAll("li[data-supporter-row='clone']");
    copies.forEach((li) => expect(li).toHaveAttribute("aria-hidden", "true"));
    expect(container.querySelector("[aria-live]")).toBeNull();
  });

  it("starts at the top and moves up one row every 1.2 seconds", () => {
    const { container } = renderList();
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(SUPPORTERS_ROTATE_MS - 1);
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(1);
    expect(track(container).style.transform).toBe("translateY(-54px)");
    expect(track(container).style.transition).toContain(`${SUPPORTERS_SLIDE_MS}ms`);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-108px)");
  });

  it("wraps around: at the copies of the first rows it jumps back to the top unseen", () => {
    const { container } = renderList();
    tick(SUPPORTERS_ROTATE_MS * 6);
    expect(track(container).style.transform).toBe(`translateY(-${6 * 54}px)`);
    tick(SUPPORTERS_SLIDE_MS);
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(track(container).style.transition).toBe("none");
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while the pointer is over the list and moves on when it leaves", () => {
    const { container } = renderList();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerEnter(list);
    tick(SUPPORTERS_ROTATE_MS * 3);
    expect(track(container).style.transform).toBe("translateY(0px)");
    fireEvent.pointerLeave(list);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while focus is inside the list", () => {
    const { container } = renderList();
    const select = screen.getByTestId("supporters-sort");
    act(() => select.focus());
    tick(SUPPORTERS_ROTATE_MS * 3);
    expect(track(container).style.transform).toBe("translateY(0px)");
    act(() => select.blur());
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while a touch is down, and a cancelled touch lets it go", () => {
    const { container } = renderList();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerDown(list, { pointerType: "touch" });
    tick(SUPPORTERS_ROTATE_MS * 2);
    expect(track(container).style.transform).toBe("translateY(0px)");
    fireEvent.pointerCancel(list);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("does not let a mouse press hold it (a press that ends in the select's popup never releases)", () => {
    const { container } = renderList();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerDown(list, { pointerType: "mouse" });
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("never rotates under prefers-reduced-motion", () => {
    reducedMotion = true;
    const { container } = renderList();
    tick(SUPPORTERS_ROTATE_MS * 10);
    expect(track(container).style.transform).toBe("translateY(0px)");
  });

  it("does not rotate three rows or fewer, and sizes the box to the rows it has", () => {
    const { container } = renderList({ rows: six.slice(0, 3) });
    tick(SUPPORTERS_ROTATE_MS * 5);
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(container.querySelectorAll("li[data-supporter-row='clone']")).toHaveLength(0);

    const two = renderList({ rows: six.slice(0, 2) });
    expect((track(two.container).parentElement as HTMLElement).style.height).toBe("94px");
  });

  it("starts again from the top when the order changes", () => {
    const { container, rerender } = renderList({ showBackers: true });
    tick(SUPPORTERS_ROTATE_MS * 2);
    expect(track(container).style.transform).toBe("translateY(-108px)");
    const boosters = six.map((r) => ({ ...r, boostCents: 1000 }));
    rerender(
      <RecentVotesList
        rows={boosters}
        sort="boosters"
        onSortChange={jest.fn()}
        showBackers
        totalCount={1049}
        onSeeAll={jest.fn()}
      />,
    );
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(screen.getByText("Top boosters", { selector: "p" })).toBeInTheDocument();
    tick(SUPPORTERS_ROTATE_MS - 1);
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(1);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });
});
