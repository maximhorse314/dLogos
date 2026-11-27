// components/nomination/__tests__/nominationPledgeBoardRead.test.tsx
/**
 * THE BOARD READ IS NOT A PODIUM, and this is the founder's 2026-08-19 repro.
 *
 * A $10 direct pledge (no prior vote, shallow identity minted at pledge time, no X handle)
 * landed on a nomination whose board already ran $150 / $130 / $100 / $50 / $25. The pledge
 * was banked, counted in the total, and reachable on the leaderboard at rank 7 — and it was
 * invisible on the two supporter surfaces, because both are fed the SAME array the page
 * reads once and that read asked for five rows:
 *
 *   BUG 1  the supporters rail showed the pledger as a plain voter with no amount, since
 *          `buildSupporterRows` had no pledge row to merge onto his profile id.
 *   BUG 2  the Supporters section's "Pledging" tab — the full list of backers — did not
 *          list him at all.
 *
 * The numbers below are the real staging board for
 * all-in-with-chamath-jason-sacks-friedberg-d5ca0794 / dario-amodei-335acb, read from the
 * live API while diagnosing this.
 *
 * The fetch mock emulates the ROUTE's own LIMIT semantics: it slices by the requested
 * `limit` while reporting `named_backer_count` over the whole board, exactly as
 * `get_nomination_pledge_leaderboard`'s window count does. That is what makes the test fail
 * on the pre-fix code rather than passing on a fixture that ignores the parameter.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";

import {
  FULL_BOARD_LIMIT,
  useNominationPledgeData,
} from "@/components/nomination/useNominationPledgeData";
import { buildSupporterRows } from "@/lib/nomination/supporterRows";

const PODCAST_ID = "6a34ca4c-b01e-4f19-af8c-094b4c28815e";
const NOMINEE_ID = "bc735a20-6f9d-42ce-9533-11fb4233ebdc";
/** The direct pledger. His signature and his pledge carry this same `profiles.id`. */
const DIRECT_PLEDGER_ID = "8e239de3-f618-4f7d-b47a-bae6fbe95189";

const BOARD = [
  { backer_id: "24739d4a", display_name: "def mos", total_amount_cents: 15000 },
  { backer_id: "a65f8a0f", display_name: "levent", total_amount_cents: 13000 },
  { backer_id: "77993fdd", display_name: "Engr. Wajid", total_amount_cents: 10000 },
  { backer_id: "55b66985", display_name: "Romain Lacombe", total_amount_cents: 5000 },
  { backer_id: "3cb18bb2", display_name: "Max Bay", total_amount_cents: 2500 },
  { backer_id: "4b591216", display_name: "michael-saylor-62a357", total_amount_cents: 1000 },
  // Rank 7. The founder's pledge, and the whole point of the fixture.
  { backer_id: DIRECT_PLEDGER_ID, display_name: "Ankit Bhatia", total_amount_cents: 1000 },
].map((row, index) => ({
  ...row,
  rank: index + 1,
  avatar_url: null,
  first_pledged_at: `2026-08-${10 + index}T18:34:07.355Z`,
  is_founder: false,
}));

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** Records every leaderboard URL the hook asked for, in call order. */
let boardRequests: string[] = [];

beforeEach(() => {
  boardRequests = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/pledge-stats")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            total_amount_cents: 55000,
            pledge_count: 8,
            unique_backers: 8,
            private_backer_count: 1,
          },
        }),
      } as Response;
    }
    boardRequests.push(url);
    const limit = Number(new URL(url, "https://example.test").searchParams.get("limit") ?? 0);
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: {
          // The route's LIMIT: fewer rows, but the count of the WHOLE board either way.
          entries: BOARD.slice(0, limit),
          named_backer_count: BOARD.length,
        },
      }),
    } as Response;
  }) as unknown as typeof fetch;
});

function readBoard() {
  return renderHook(
    () =>
      useNominationPledgeData({
        podcastId: PODCAST_ID,
        nomineeProfileId: NOMINEE_ID,
        enabled: true,
      }),
    { wrapper: wrapper(makeClient()) }
  );
}

it("reads the whole board, so a pledger below the podium is in it", async () => {
  const { result } = readBoard();
  await waitFor(() => expect(result.current.board.entries.length).toBeGreaterThan(0));

  const mine = result.current.board.entries.find((e) => e.backer_id === DIRECT_PLEDGER_ID);
  expect(mine).toBeDefined();
  expect(mine?.total_amount_cents).toBe(1000);
  expect(result.current.board.entries).toHaveLength(BOARD.length);
});

it("asks for the route's ceiling, not a podium", async () => {
  const { result } = readBoard();
  await waitFor(() => expect(boardRequests.length).toBeGreaterThan(0));
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  expect(boardRequests[0]).toContain(`limit=${FULL_BOARD_LIMIT}`);
  // One board, one key. A second distinct limit here means a second request for the same
  // rows, which is what the rail card used to buy by asking for 10 of its own.
  expect(new Set(boardRequests)).toHaveProperty("size", 1);
});

it("reports how many backers the board can name, before the limit", async () => {
  const { result } = readBoard();
  await waitFor(() => expect(result.current.namedBackerCount).toBeGreaterThan(0));
  expect(result.current.namedBackerCount).toBe(BOARD.length);
});

it("BUG 1: the rail states the direct pledger's amount on the row it merged onto", async () => {
  const { result } = readBoard();
  await waitFor(() => expect(result.current.board.entries.length).toBeGreaterThan(0));

  const rows = buildSupporterRows(
    {
      // His vote, as the page hands signatures down: X-less shallow identity, so the only
      // thing joining the two contributions is `profiles.id`.
      signatures: [
        {
          id: "a9ab3822-f1e5-4f72-9dc0-01a0abdbe692",
          profileId: DIRECT_PLEDGER_ID,
          displayName: "Ankit B.",
          avatarUrl: null,
          createdAt: "2026-08-19T18:34:04.610Z",
          comment: null,
        },
      ],
      pledges: result.current.board.entries.map((entry) => ({
        id: `${entry.backer_id ?? entry.rank}`,
        profileId: entry.backer_id,
        displayName: entry.display_name,
        avatarUrl: entry.avatar_url,
        amountCents: entry.total_amount_cents,
        at: entry.first_pledged_at,
      })),
    },
    "recent"
  );

  const mine = rows.find((row) => row.key === `profile:${DIRECT_PLEDGER_ID}`);
  expect(mine).toBeDefined();
  // The gold "$10.00 pledged" chip is rendered from this number. Zero is the reported bug.
  expect(mine?.pledgeCents).toBe(1000);
  expect(mine?.kind).toBe("pledger");
  // One row, not two: the vote and the pledge are the same person.
  expect(rows.filter((row) => row.displayName === "Ankit B.")).toHaveLength(1);
});

it("BUG 2: the direct pledger is among the rows the Pledging tab is given", async () => {
  const { result } = readBoard();
  await waitFor(() => expect(result.current.board.entries.length).toBeGreaterThan(0));

  // The tab renders `board.entries` directly (`pledges={sharePledge.board.entries}`), so
  // this is the array it lists, and it must be a complete one.
  const names = result.current.board.entries.map((entry) => entry.display_name);
  expect(names).toContain("Ankit Bhatia");
  expect(result.current.board.entries).toHaveLength(result.current.namedBackerCount);
});
