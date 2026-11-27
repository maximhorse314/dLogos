import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NominationMoneyBadges } from "@/components/pledges/NominationMoneyBadges";

const realFetch = global.fetch;
beforeAll(() => {
  global.fetch = jest.fn(async (url: any) => ({
    ok: true,
    json: async () =>
      String(url).includes("pledge-leaderboard")
        ? { success: true, data: { entries: [{ display_name: "Ada", total_amount_cents: 25000 }] } }
        : { success: true, data: { boosts: [{ id: "b1", profile_id: "p1", display_name: "Bob", avatar_url: null, amount_cents: 600, paid_at: null }] } },
  })) as any;
});
afterAll(() => { global.fetch = realFetch; });

/*
 * DRIVEN WITH POINTER EVENTS, not focus: Radix only opens on focus when the
 * browser reports `:focus-visible` (keyboard focus), which jsdom's fireEvent
 * cannot produce — a focus-driven version of this test fails against a
 * component that works. Pointer enter + move is the path a real mouse takes,
 * verified against headless Chrome before this test pinned it.
 */
it("opens the top-3 hover on pointer hover", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NominationMoneyBadges podcastId="pod-1" xHandle="ada" pledgeTotalCents={43500} boostTotalCents={1800} />
    </QueryClientProvider>
  );
  const trigger = screen.getByText("$435 Pledged").parentElement!;
  await act(async () => {
    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    fireEvent.pointerMove(trigger, { pointerType: "mouse" });
  });
  // Radix renders the content twice (visible + aria announcement), so findAll.
  expect((await screen.findAllByText("Top backers")).length).toBeGreaterThan(0);
  expect((await screen.findAllByText("Ada")).length).toBeGreaterThan(0);
  expect((await screen.findAllByText("$250")).length).toBeGreaterThan(0);
});
