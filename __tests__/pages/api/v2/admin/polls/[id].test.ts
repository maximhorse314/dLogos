import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/polls/[id]";

/**
 * Closing a poll is the admin action that gives "Decided" a meaning, so the two
 * halves that are invisible from the UI are pinned here: deciding must stamp a
 * date (the table's CHECK refuses a decided poll without one), and reopening
 * must undo the decision rather than only the status — otherwise a reopened
 * poll keeps rendering a receipt for a result that is open again.
 */

let existing: { id: string; status: string } = { id: "poll1", status: "open" };
const pollUpdates: Array<Record<string, unknown>> = [];
const optionUpdates: Array<Record<string, unknown>> = [];

/** A node that can be awaited directly or chained through .eq()/.maybeSingle(). */
function chain(result: unknown = { data: null, error: null }) {
  const node: Record<string, unknown> = {};
  node.eq = () => node;
  node.maybeSingle = async () => result;
  node.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return node;
}

const fromMock = jest.fn((table: string) => {
  if (table === "polls") {
    return {
      select: () => chain({ data: existing, error: null }),
      update: (patch: Record<string, unknown>) => {
        pollUpdates.push(patch);
        return chain();
      },
    };
  }
  return {
    select: () => chain({ data: [], error: null }),
    update: (patch: Record<string, unknown>) => {
      optionUpdates.push(patch);
      return chain();
    },
  };
});

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() =>
    Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } }),
  ),
}));

async function patch(body: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "PATCH",
    query: { id: "poll1" },
    body,
  });
  await handler(req, res);
  return res;
}

describe("PATCH /api/v2/admin/polls/[id] — closing and reopening", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pollUpdates.length = 0;
    optionUpdates.length = 0;
    existing = { id: "poll1", status: "open" };
  });

  it("stamps a date when closing, and marks exactly one winner", async () => {
    const res = await patch({ status: "decided", winning_option_id: "11111111-1111-4111-8111-111111111111", outcome: "Ninety minutes it is." });
    expect(res._getStatusCode()).toBe(200);

    const write = pollUpdates[0];
    expect(write.status).toBe("decided");
    expect(typeof write.decided_at).toBe("string");
    expect(write.outcome).toBe("Ninety minutes it is.");

    // Every other option is cleared first, so a second close cannot leave two.
    expect(optionUpdates).toEqual([{ is_winner: false }, { is_winner: true }]);
  });

  it("undoes the decision when reopening, not just the status", async () => {
    existing = { id: "poll1", status: "decided" };
    const res = await patch({ status: "open" });
    expect(res._getStatusCode()).toBe(200);

    const write = pollUpdates[0];
    expect(write.status).toBe("open");
    expect(write.decided_at).toBeNull();
    expect(write.outcome).toBeNull();
    expect(typeof write.opened_at).toBe("string");
    // and the check mark goes with it
    expect(optionUpdates).toEqual([{ is_winner: false }]);
  });

  it("leaves a decision alone when the poll was never decided", async () => {
    await patch({ status: "open" });
    const write = pollUpdates[0];
    expect(write).not.toHaveProperty("decided_at");
    expect(write).not.toHaveProperty("outcome");
    expect(optionUpdates).toEqual([]);
  });

  it("hiding a decided poll keeps its decision intact", async () => {
    existing = { id: "poll1", status: "decided" };
    await patch({ status: "hidden" });
    const write = pollUpdates[0];
    expect(write.status).toBe("hidden");
    expect(write).not.toHaveProperty("decided_at");
    expect(write).not.toHaveProperty("outcome");
    expect(optionUpdates).toEqual([]);
  });

  it("refuses a slug edit, because a permalink is minted once", async () => {
    await patch({ slug: "a-nicer-slug", question: "Which mic should Saylor take first?" });
    expect(pollUpdates[0]).not.toHaveProperty("slug");
  });
});
