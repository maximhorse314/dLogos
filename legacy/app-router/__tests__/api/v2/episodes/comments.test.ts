/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

/**
 * `episode_comments` reaches `profiles` three ways (its own `profile_id`, and through the likes and
 * reports tables), so PostgREST refuses a bare `author:profiles(...)` embed with PGRST201. The fake
 * below answers the same way, so these tests fail on a select that does not name the foreign key.
 */
const EPISODE = "00000000-0000-4000-8000-000000000e01";
const PARENT = "00000000-0000-4000-8000-000000000c01";
const AMBIGUOUS = /:\s*profiles\(/;

let rows: Record<string, unknown>;
let inserts: { table: string; row: Record<string, unknown> }[];

function from(table: string) {
  let columns = "";
  let inserted = false;
  const result = () => {
    if (table === "episode_comments" && AMBIGUOUS.test(columns)) return { data: null, error: { code: "PGRST201" } };
    if (inserted && !columns) return { data: null, error: null };
    return { data: rows[table] ?? null, error: null };
  };
  const query = {
    select: (c = "*") => ((columns = c), query),
    eq: () => query,
    insert: (row: Record<string, unknown>) => (inserts.push({ table, row }), (inserted = true), query),
    single: async () => result(),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko),
  };
  return query;
}

jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({ from }) }));
jest.mock("@/utils/authServer", () => ({ getAllAuthUserProfileId: async () => "replier-profile" }));
jest.mock("@/utils/apiSecurity", () => ({ withApiSecurity: async () => ({ success: true }) }));
const waitUntil = jest.fn();
jest.mock("@vercel/functions", () => ({ waitUntil: (p: Promise<unknown>) => waitUntil(p) }));

async function call(handler: (req: NextApiRequest, res: NextApiResponse) => unknown, query: Record<string, string>, body: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", query, body });
  await handler(req, res);
  await Promise.all(waitUntil.mock.calls.map(([p]) => p)); // the side effects run after the response
  return { status: res._getStatusCode(), body: res._getJSONData() };
}

beforeEach(() => {
  waitUntil.mockClear();
  inserts = [];
  rows = {
    episode_comments: {
      id: PARENT,
      episode_id: EPISODE,
      parent_comment_id: null,
      profile_id: "parent-author",
      content: "The parent comment",
      author: { id: "parent-author", username: "maya", first_name: "Maya", last_name: "Chen", supabase_user_id: "auth-parent" },
      episode: { slug: "ep", title: "Episode", podcast: { slug: "pod", name: "Pod" } },
    },
    episodes: { slug: "ep", title: "Episode", podcast: { slug: "pod" } },
    profiles: { first_name: "Sam", last_name: null, username: "sam" },
  };
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("episode comment queries name the profiles foreign key", () => {
  it("a reply notifies the parent comment's author", async () => {
    const { default: handler } = await import("@/app/api/v2/episodes/[id]/comments/handler");
    const res = await call(handler, { id: EPISODE }, { content: "A reply", parent_comment_id: PARENT });
    expect(res.status).toBe(201);
    expect(inserts.find((i) => i.table === "notifications")?.row).toMatchObject({ type: "EPISODE_COMMENT_REPLY", to: "auth-parent" });
  });

  it("hands the reply notification to waitUntil, so it outlives the response", async () => {
    const { default: handler } = await import("@/app/api/v2/episodes/[id]/comments/handler");
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", query: { id: EPISODE }, body: { content: "A reply", parent_comment_id: PARENT } });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(201);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(inserts.find((i) => i.table === "notifications")?.row).toMatchObject({ type: "EPISODE_COMMENT_REPLY" });
  });

  it("a top-level comment schedules no notification", async () => {
    const { default: handler } = await import("@/app/api/v2/episodes/[id]/comments/handler");
    const res = await call(handler, { id: EPISODE }, { content: "Top level" });
    expect(res.status).toBe(201);
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("a report finds the comment and is recorded", async () => {
    const { default: handler } = await import("@/app/api/v2/episodes/comments/[commentId]/report/handler");
    const res = await call(handler, { commentId: PARENT }, { reason: "spam" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: { reported: true } });
    expect(inserts.find((i) => i.table === "episode_comment_reports")?.row).toMatchObject({ comment_id: PARENT, reporter_profile_id: "replier-profile" });
  });
});
