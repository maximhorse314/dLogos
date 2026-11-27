import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { SupporterRow, SupporterSort } from "@/lib/nomination/supporterRows";
import type { NominationLiveModel } from "../../../_lib/liveModel";
import {
  SUPPORTERS_ROTATE_MS,
  SUPPORTERS_SLIDE_MS,
  buildRailSupporters,
  supporterDetail,
} from "../../../_lib/railSupporters";
import { VoteCardSupportersBody } from "../VoteCardSupporters";

/**
 * The vote card's supporters list, as the original's `RecentVotesList` pins it
 * (`components/nomination/__tests__/RecentVotesList.test.tsx`): the title names the order, a
 * native select chooses it, and three rows show while the rest rotate up through them. Here
 * the body is a server component and the select swaps through the page's `SwapRegion`
 * (`data-swap-select`), so the tests check what the select carries rather than a handler.
 */

jest.mock("../../../_lib/sectionActions", () => ({ loadVoteCardSupportersBody: jest.fn() }));
jest.mock("../../../_lib/requestModel", () => ({ sectionTarget: jest.fn() }));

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

const signature = (i: number, over: Record<string, unknown> = {}) => ({
  id: `sig-${i}`,
  signer_id: `p-${i}`,
  display_name: `Fan ${i}`,
  is_public: true,
  signature_number: 100 - i,
  created_at: new Date(Date.UTC(2026, 8, 20, 12 - i)).toISOString(),
  ...over,
});
const six = Array.from({ length: 6 }, (_, i) => signature(i + 1));

function model({
  signatures = six as unknown[],
  boosts = [] as unknown[],
  board = [] as unknown[],
  pledgeReady = false,
}: { signatures?: unknown[]; boosts?: unknown[]; board?: unknown[]; pledgeReady?: boolean } = {}) {
  return {
    pledgeReady,
    core: {},
    data: {
      // The live counts (`createLiveData`'s tally): the vote count "See all" states.
      tally: () => Promise.resolve({ signatureCount: 1049, pledgeStats: null }),
      sections: () => Promise.resolve({ signatures, totalSignatures: 1049 }),
      boosting: () => Promise.resolve({ boosts }),
      pledging: () => Promise.resolve({ board }),
    },
  } as unknown as NominationLiveModel;
}

async function renderBody(sort: SupporterSort = "recent", opts: Parameters<typeof model>[0] = {}) {
  const body = await VoteCardSupportersBody({ model: model(opts), sort });
  return render(<>{body}</>);
}

const track = (c: HTMLElement) => c.querySelector("ul")?.parentElement as HTMLElement;
const tick = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe("VoteCardSupporters: the order control and the title", () => {
  it.each<[SupporterSort, string]>([
    ["recent", "Recent votes"],
    ["boosters", "Top boosters"],
    ["pledgers", "Top backers"],
  ])("titles the %s order %s", async (sort, title) => {
    const rich = six.map((s) => ({ ...s, boosted: true, boost_amount_cents: 500, pledged: true, pledge_amount_cents: 1000 }));
    await renderBody(sort, { signatures: rich, pledgeReady: true });
    expect(screen.getByText(title, { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: title })).toBeInTheDocument();
  });

  it("offers Top backers only where pledging is on", async () => {
    const { unmount } = await renderBody("recent");
    const labels = () => within(screen.getByTestId("supporters-sort")).getAllByRole("option").map((o) => o.textContent);
    expect(labels()).toEqual(["Recent", "Top boosters"]);
    unmount();
    await renderBody("recent", { pledgeReady: true });
    expect(labels()).toEqual(["Recent", "Top boosters", "Top backers"]);
  });

  it("is a native select the swap region reads: each option is a state and its URL", async () => {
    await renderBody("boosters", { pledgeReady: true });
    const select = screen.getByRole("combobox", { name: "Order supporters by" }) as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveAttribute("data-swap-select");
    expect(JSON.parse(select.value)).toEqual({ sort: "boosters" });
    const options = within(select).getAllByRole("option") as HTMLOptionElement[];
    expect(options.map((o) => JSON.parse(o.value))).toEqual([{ sort: "recent" }, { sort: "boosters" }, { sort: "pledgers" }]);
    expect(options.map((o) => o.dataset.swapHref)).toEqual([
      "supporters_sort=",
      "supporters_sort=boosters",
      "supporters_sort=pledgers",
    ]);
    // The body names its own state, so the region keeps it.
    expect(document.querySelector("[data-swap-current]")).toHaveAttribute("data-swap-current", JSON.stringify({ sort: "boosters" }));
  });

  it("keeps the header and says so when a money order has nobody in it", async () => {
    await renderBody("boosters");
    expect(screen.getByText("Top boosters", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("No boosters yet.")).toBeInTheDocument();
    expect(screen.getByTestId("supporters-sort")).toBeInTheDocument();
  });

  it("renders nothing before anyone public has supported", async () => {
    expect(await VoteCardSupportersBody({ model: model({ signatures: [] }), sort: "recent" })).toBeNull();
    const privateOnly = six.map((s) => ({ ...s, is_public: false }));
    expect(await VoteCardSupportersBody({ model: model({ signatures: privateOnly }), sort: "recent" })).toBeNull();
  });

  it("links to every vote", async () => {
    await renderBody();
    expect(screen.getByRole("link", { name: /See all 1,049 votes/ })).toHaveAttribute("href", "#supporters");
  });
});

describe("VoteCardSupporters: each row's line suits the order", () => {
  const row = (over: Partial<SupporterRow> = {}): SupporterRow => ({
    key: "profile:1",
    displayName: "Fan 1",
    comment: null,
    time: null,
    boostCents: 0,
    pledgeCents: 0,
    kind: "voter",
    signatureNumber: null,
    ...over,
  });
  const backer = row({ signatureNumber: 42, boostCents: 2500, pledgeCents: 50000 });

  it("states the vote on the recent list, the boost and the pledge on theirs", () => {
    expect(supporterDetail(backer, "recent", true)).toBe("Voter #42");
    expect(supporterDetail(backer, "boosters", true)).toBe("$25 boosted");
    expect(supporterDetail(backer, "pledgers", true)).toBe("$500 pledged");
  });

  it("shows what a supporter gave when no vote of theirs is on the list", () => {
    expect(supporterDetail(row({ boostCents: 500 }), "recent", false)).toBe("$5 boosted");
    // Pledged money is only stated where pledging is on.
    expect(supporterDetail(row({ pledgeCents: 900 }), "recent", false)).toBeNull();
  });

  it("stamps a voter's pledge and boost with their own time, not the vote's (BLD-2578)", () => {
    const votedAt = "2026-10-01T12:00:00.000Z";
    const pledgedAt = "2026-10-15T12:00:00.000Z";
    const boostedAt = "2026-10-14T12:00:00.000Z";
    const voter = signature(1, { created_at: votedAt, pledged: true, pledge_amount_cents: 2500, pledged_at: pledgedAt, boosted: true, boost_amount_cents: 500, boosted_at: boostedAt });
    expect(buildRailSupporters({ signatures: [voter], boosts: [], board: [] }, "pledgers")[0].time).toBe(pledgedAt);
    const boosterOnly = { ...voter, pledged: false, pledge_amount_cents: null, pledged_at: null };
    expect(buildRailSupporters({ signatures: [boosterOnly], boosts: [], board: [] }, "boosters")[0].time).toBe(boostedAt);
  });

  it("carries each signer's vote ordinal into the rows", () => {
    const rows = buildRailSupporters({ signatures: [signature(1, { signature_number: 42 })], boosts: [], board: [] }, "recent");
    expect(rows[0].signatureNumber).toBe(42);
  });

  it("renders the line in the row", async () => {
    await renderBody("recent", { signatures: [signature(1, { signature_number: 42 })] });
    expect(screen.getByText("Voter #42")).toBeInTheDocument();
    expect(screen.getByText("Fan 1")).toBeInTheDocument();
  });

  it("lists a booster who never voted on the recent list, by what they gave", async () => {
    await renderBody("recent", {
      signatures: [signature(1)],
      boosts: [{ id: "b1", profile_id: "p-9", display_name: "Booster", amount_cents: 700, paid_at: new Date().toISOString() }],
    });
    expect(screen.getByText("Booster")).toBeInTheDocument();
    expect(screen.getByText("$7 boosted")).toBeInTheDocument();
  });

  it("never gives a nameless supporter an avatar or invented initials", async () => {
    const { container } = await renderBody("recent", {
      signatures: [signature(1, { display_name: null, first_name: null, signer: { avatar_url: "https://example.com/a.png" } })],
    });
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("?")).toBeInTheDocument();
  });
});

describe("VoteCardSupporters: the rotation", () => {
  it("shows three rows at a fixed height and keeps the whole list in a stable order", async () => {
    const { container } = await renderBody();
    expect((track(container).parentElement as HTMLElement).style.height).toBe("148px");
    const names = (sel: string) => Array.from(container.querySelectorAll(sel)).map((li) => li.textContent?.match(/Fan \d/)?.[0]);
    expect(names("li[data-supporter-row='row']")).toEqual(["Fan 1", "Fan 2", "Fan 3", "Fan 4", "Fan 5", "Fan 6"]);
    expect(names("li[data-supporter-row='clone']")).toEqual(["Fan 1", "Fan 2", "Fan 3"]);
    container.querySelectorAll("li[data-supporter-row='clone']").forEach((li) => expect(li).toHaveAttribute("aria-hidden", "true"));
    expect(container.querySelector("[aria-live]")).toBeNull();
  });

  it("starts at the top and moves up one row every 1.2 seconds", async () => {
    const { container } = await renderBody();
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(SUPPORTERS_ROTATE_MS - 1);
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(1);
    expect(track(container).style.transform).toBe("translateY(-54px)");
    expect(track(container).style.transition).toContain(`${SUPPORTERS_SLIDE_MS}ms`);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-108px)");
  });

  it("wraps around: at the copies of the first rows it jumps back to the top unseen", async () => {
    const { container } = await renderBody();
    tick(SUPPORTERS_ROTATE_MS * 6);
    expect(track(container).style.transform).toBe(`translateY(-${6 * 54}px)`);
    tick(SUPPORTERS_SLIDE_MS);
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(track(container).style.transition).toBe("none");
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while the pointer is over the list and moves on when it leaves", async () => {
    const { container } = await renderBody();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerEnter(list);
    tick(SUPPORTERS_ROTATE_MS * 3);
    expect(track(container).style.transform).toBe("translateY(0px)");
    fireEvent.pointerLeave(list);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while focus is inside the list (the sort select included)", async () => {
    const { container } = await renderBody();
    const select = screen.getByTestId("supporters-sort");
    act(() => select.focus());
    tick(SUPPORTERS_ROTATE_MS * 3);
    expect(track(container).style.transform).toBe("translateY(0px)");
    act(() => select.blur());
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("holds while a touch is down, and a cancelled touch lets it go", async () => {
    const { container } = await renderBody();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerDown(list, { pointerType: "touch" });
    tick(SUPPORTERS_ROTATE_MS * 2);
    expect(track(container).style.transform).toBe("translateY(0px)");
    fireEvent.pointerCancel(list);
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("does not let a mouse press hold it (a press that ends in the select's popup never releases)", async () => {
    const { container } = await renderBody();
    const list = container.querySelector("[data-supporters-list]") as HTMLElement;
    fireEvent.pointerDown(list, { pointerType: "mouse" });
    tick(SUPPORTERS_ROTATE_MS);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });

  it("never rotates under prefers-reduced-motion", async () => {
    reducedMotion = true;
    const { container } = await renderBody();
    tick(SUPPORTERS_ROTATE_MS * 10);
    expect(track(container).style.transform).toBe("translateY(0px)");
  });

  it("does not rotate three rows or fewer, and sizes the box to the rows it has", async () => {
    const { container, unmount } = await renderBody("recent", { signatures: six.slice(0, 3) });
    tick(SUPPORTERS_ROTATE_MS * 5);
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(container.querySelectorAll("li[data-supporter-row='clone']")).toHaveLength(0);
    unmount();

    const two = await renderBody("recent", { signatures: six.slice(0, 2) });
    expect((track(two.container).parentElement as HTMLElement).style.height).toBe("94px");
  });

  it("starts again from the top when the order changes", async () => {
    const boosted = six.map((s) => ({ ...s, boosted: true, boost_amount_cents: 1000 }));
    const { container, rerender } = await renderBody("recent", { signatures: boosted });
    tick(SUPPORTERS_ROTATE_MS * 2);
    expect(track(container).style.transform).toBe("translateY(-108px)");
    rerender(<>{await VoteCardSupportersBody({ model: model({ signatures: boosted }), sort: "boosters" })}</>);
    expect(track(container).style.transform).toBe("translateY(0px)");
    expect(screen.getByText("Top boosters", { selector: "p" })).toBeInTheDocument();
    tick(SUPPORTERS_ROTATE_MS - 1);
    expect(track(container).style.transform).toBe("translateY(0px)");
    tick(1);
    expect(track(container).style.transform).toBe("translateY(-54px)");
  });
});
