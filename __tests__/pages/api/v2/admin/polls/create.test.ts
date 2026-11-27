import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/polls/create";

/**
 * An admin-written poll. The table already allowed one — `source` accepts
 * 'admin' and the evidence constraint only binds generated polls — so the work
 * is all in the route: the shape supplies `kind`, the subject goes in exactly
 * one column, and a subject that already has an open poll has to come back as
 * a sentence rather than a 500.
 */

const inserted: Record<string, unknown[]> = { polls: [], poll_options: [] };
const deleted: string[] = [];
let pollInsertError: { code?: string; message?: string } | null = null;
let optionInsertError: { message: string } | null = null;

function chain(result: unknown) {
  const node: Record<string, unknown> = {};
  node.select = () => node;
  node.eq = () => node;
  node.maybeSingle = async () => result;
  node.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return node;
}

const fromMock = jest.fn((table: string) => ({
  insert: (row: unknown) => {
    if (table === "polls") {
      inserted.polls.push(row);
      if (pollInsertError) return chain({ data: null, error: pollInsertError });
      return chain({ data: { id: "poll-1", slug: (row as { slug: string }).slug }, error: null });
    }
    inserted.poll_options.push(row);
    return chain({ data: null, error: optionInsertError });
  },
  delete: () => ({
    eq: (_col: string, id: string) => {
      deleted.push(id);
      return Promise.resolve({ error: null });
    },
  }),
}));

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() =>
    Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } }),
  ),
}));

const SPEAKER = "11111111-1111-4111-8111-111111111111";

function body(over: Record<string, unknown> = {}) {
  return {
    subject: { type: "speaker", id: SPEAKER },
    archetype: "which_mic",
    question: "Which room should Michael Saylor walk into first?",
    stake: "Decides where the room pushes next.",
    options: [{ label: "The Joe Rogan Experience" }, { label: "Dwarkesh Podcast" }],
    ...over,
  };
}

async function post(payload: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", body: payload });
  await handler(req, res);
  return res;
}

describe("POST /api/v2/admin/polls/create", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    inserted.polls = [];
    inserted.poll_options = [];
    deleted.length = 0;
    pollInsertError = null;
    optionInsertError = null;
  });

  it("writes the poll with the shape's kind, one subject column, and admin provenance", async () => {
    const res = await post(body());
    expect(res._getStatusCode()).toBe(201);

    const row = inserted.polls[0] as Record<string, unknown>;
    expect(row.subject_speaker_id).toBe(SPEAKER);
    expect(row.subject_podcast_id).toBeUndefined();
    // which_mic is a guest-kind shape; the admin never types `kind`.
    expect(row.kind).toBe("guest");
    expect(row.archetype).toBe("which_mic");
    expect(row.source).toBe("admin");
    // Only a generated poll has to show sources.
    expect(row.evidence).toEqual([]);
    expect(row.model_meta).toEqual({ written_by: "admin@dlogos.xyz" });
    expect(String(row.slug)).toMatch(/^which-room-should-michael-saylor-walk-into-first-[a-z0-9]{6}$/);

    const options = inserted.poll_options[0] as Array<Record<string, unknown>>;
    expect(options.map((o) => o.position)).toEqual([0, 1]);
    expect(options[0]).toMatchObject({ poll_id: "poll-1", label: "The Joe Rogan Experience" });
  });

  it("opens it now, or holds it as a draft", async () => {
    await post(body());
    expect(inserted.polls[0]).toMatchObject({ status: "open" });
    expect(typeof (inserted.polls[0] as Record<string, unknown>).opened_at).toBe("string");

    inserted.polls = [];
    await post(body({ status: "draft" }));
    expect(inserted.polls[0]).toMatchObject({ status: "draft", opened_at: null });
  });

  it("refuses a shape that does not apply to the subject", async () => {
    // next_guest is a podcast shape; a speaker poll cannot take it.
    const res = await post(body({ archetype: "next_guest" }));
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("archetype_subject_mismatch");
    expect(inserted.polls).toHaveLength(0);
  });

  it("refuses an unknown shape, a statement, and two options that say the same thing", async () => {
    expect((await post(body({ archetype: "nope" })))._getStatusCode()).toBe(400);
    expect((await post(body({ question: "Saylor should go on Rogan." })))._getStatusCode()).toBe(400);
    const dupes = await post(
      body({ options: [{ label: "Rogan" }, { label: " rogan " }] }),
    );
    expect(JSON.parse(dupes._getData()).error).toBe("duplicate_options");
    expect(inserted.polls).toHaveLength(0);
  });

  it("explains a subject that already has an open poll instead of 500ing", async () => {
    pollInsertError = { code: "23505", message: "duplicate key value violates unique constraint \"idx_polls_one_open_per_speaker\"" };
    const res = await post(body());
    expect(res._getStatusCode()).toBe(409);
    const json = JSON.parse(res._getData());
    expect(json.error).toBe("subject_already_open");
    expect(json.message).toMatch(/already has an open poll/);
    // Not retried: a fresh slug cannot fix a subject clash.
    expect(inserted.polls).toHaveLength(1);
  });

  it("retries once on a slug clash, because a fresh suffix does fix that", async () => {
    pollInsertError = { code: "23505", message: "duplicate key value violates unique constraint \"polls_slug_key\"" };
    await post(body());
    expect(inserted.polls).toHaveLength(2);
    const [first, second] = inserted.polls as Array<{ slug: string }>;
    expect(first.slug).not.toBe(second.slug);
  });

  it("does not leave a poll with no options behind", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    optionInsertError = { message: "options blew up" };
    const res = await post(body());
    expect(res._getStatusCode()).toBe(500);
    expect(deleted).toEqual(["poll-1"]);
    expect(errorSpy).toHaveBeenCalledWith("[admin/polls] create failed:", expect.stringContaining("options blew up"));
    errorSpy.mockRestore();
  });
});
