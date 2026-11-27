import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const order: string[] = [];
const flush = jest.fn(async () => {
  order.push("flush");
});
jest.mock("@/app/_shared/sections/play/swipe/useSwipeController", () => ({
  useSwipeController: () => ({ voting: { flush }, onKey: () => false }),
}));
// The deck's own parts: a stand-in that renders a sheet link, as the details sheet does (its href is the room's).
const ROOM_HREF = "/podcasts/jre/guests/ada";
jest.mock("@/app/_shared/sections/play/swipe/SwipeFull", () => ({
  SwipeFull: () => <a href={ROOM_HREF}>Open the nomination page</a>,
}));
jest.mock("@/app/_shared/sections/play/swipe/SwipeOverlays", () => ({ SwipeOverlays: () => null }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
const push = jest.fn((href: string) => order.push(`go ${href}`));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const loadDeck = jest.fn();
jest.mock("../actions", () => ({ loadOnboardingSwipeDeck: (...a: unknown[]) => loadDeck(...a) }));

import { OnboardingSwipe } from "../OnboardingSwipe";

const room = {
  id: "jre:ada",
  podcastId: "jre",
  podcastSlug: "jre",
  show: "JRE",
  showImageRaw: null,
  guest: "Ada",
  guestImageRaw: null,
  nomineeSlug: "ada",
  nomineeProfileId: "p-ada",
  xHandle: "ada",
  votes: 3,
  votes7d: 0,
  domains: [],
  fresh: false,
  pick: 0,
};

// Each test deals from its own picks: the deck read is cached per set of picks.
let seq = 0;

function setup() {
  const onFinish = jest.fn(() => order.push("finish"));
  const onBack = jest.fn(() => order.push("back"));
  const flushRef = { current: null as (() => Promise<void>) | null };
  render(<OnboardingSwipe podcastIds={[`show-${++seq}`]} xHandles={["@ada"]} onBack={onBack} onFinish={onFinish} flushRef={flushRef} />);
  return { onFinish, onBack, flushRef };
}

beforeEach(() => {
  order.length = 0;
  jest.clearAllMocks();
  loadDeck.mockResolvedValue({ success: true, data: { rooms: [room], asOf: "x" } });
});

describe("OnboardingSwipe", () => {
  it("deals the deck from the fan's picks", async () => {
    setup();
    await screen.findByText("Open the nomination page");
    expect(loadDeck).toHaveBeenCalledWith({ podcastIds: [`show-${seq}`], xHandles: ["@ada"] });
  });

  it("sends the pending vote before Done finishes onboarding", async () => {
    const { onFinish } = setup();
    await screen.findByText("Open the nomination page");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
    });
    await waitFor(() => expect(onFinish).toHaveBeenCalled());
    expect(order).toEqual(["flush", "finish"]);
  });

  it("hands the overlay its vote sender, so closing mid-deck sends the vote too", async () => {
    const { flushRef } = setup();
    await screen.findByText("Open the nomination page");
    expect(flushRef.current).toBe(flush);
  });

  it("a link in a sheet sends the vote, finishes, then goes", async () => {
    setup();
    await screen.findByText("Open the nomination page");
    await act(async () => {
      fireEvent.click(screen.getByText("Open the nomination page"));
    });
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(order).toEqual(["flush", "finish", "go /podcasts/jre/guests/ada"]);
  });

  it("says so when the deck cannot be read, and Done still finishes", async () => {
    loadDeck.mockResolvedValueOnce({ success: false, error: "internal", message: "Nominations aren't available right now." });
    const { onFinish } = setup();
    await screen.findByText(/Couldn.t load nominations right now/);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onFinish).toHaveBeenCalled();
  });
});
