import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/links/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The load-bearing rules: the alias is normalised BEFORE it is written or looked
 * up (a row stored uppercase is a link that resolves for nobody, since /d/ lowers
 * the incoming segment), a collision answers 409 with a sentence rather than a
 * 500, and DELETE is scoped to the open page as well as to the alias.
 */
describe("/api/v2/admin/hub/links", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "select" | "insert" | "delete" | "update" | "upsert";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    order?: [string, unknown];
    limit?: number;
    values?: Record<string, unknown>;
    onConflict?: unknown;
  }

  function makeClient(
    opts: {
      rows?: unknown[];
      inserted?: unknown;
      existing?: unknown;
      deleted?: unknown[];
      updated?: unknown[];
      error?: { message?: string; code?: string };
      upsertError?: { message?: string };
    } = {}
  ) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [], is: [] };
      const b: Record<string, unknown> = {
        select: () => {
          if (rec.op === "select") calls.push(rec);
          // A DELETE's (or UPDATE's) terminal .select() resolves with the touched rows.
          if (rec.op === "delete") return Promise.resolve({ data: opts.deleted ?? [], error: opts.error ?? null });
          if (rec.op === "update") return Promise.resolve({ data: opts.updated ?? [], error: opts.error ?? null });
          return b;
        },
        insert: (values: Record<string, unknown>) => {
          rec.op = "insert";
          rec.values = values;
          calls.push(rec);
          return b;
        },
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          calls.push(rec);
          return b;
        },
        upsert: (values: Record<string, unknown>, o: unknown) => {
          rec.op = "upsert";
          rec.values = values;
          rec.onConflict = o;
          calls.push(rec);
          return Promise.resolve({ data: null, error: opts.upsertError ?? null });
        },
        delete: () => {
          rec.op = "delete";
          calls.push(rec);
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        is: (c: string, v: unknown) => {
          rec.is.push([c, v]);
          return b;
        },
        order: (c: string, o: unknown) => {
          rec.order = [c, o];
          return b;
        },
        limit: (n: number) => {
          rec.limit = n;
          return Promise.resolve({ data: opts.rows ?? [], error: opts.error ?? null });
        },
        maybeSingle: async () => ({ data: opts.existing ?? null, error: opts.error ?? null }),
        single: async () => ({ data: opts.inserted ?? null, error: opts.error ?? null }),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(method: "GET" | "POST" | "PATCH" | "DELETE", init: { query?: Record<string, string>; body?: Record<string, unknown> }) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method,
      query: init.query ?? {},
      body: init.body,
      url: "/api/v2/admin/hub/links",
    });
    return { req, res, done: handler(req, res) };
  }

  const gateWith = (client: unknown) =>
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", adminUserId: "user-1", serviceClient: client });

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID } });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("GET lists this page's links, newest first, scoped with .is on the NULL ref", async () => {
    const { client, calls } = makeClient({
      rows: [{ id: "l1", alias: "jre", disabled: false, created_at: "2026-08-10T00:00:00.000Z", source: "admin" }],
    });
    gateWith(client);

    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID } });
    await done;

    expect(calls[0].table).toBe("url_aliases");
    expect(calls[0].eq).toEqual(expect.arrayContaining([["entity_type", "podcast"], ["podcast_id", PODCAST_ID]]));
    expect(calls[0].is).toEqual([["profile_id", null]]);
    expect(calls[0].order).toEqual(["created_at", { ascending: false }]);

    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    // RESTATED (t202): a link now says who made it and whether shares use it.
    expect(body.data).toEqual([
      { id: "l1", alias: "jre", disabled: false, createdAt: "2026-08-10T00:00:00.000Z", source: "admin", shared: false },
    ]);
  });

  it("GET marks the auto alias and the one shares use", async () => {
    const { client } = makeClient({
      rows: [
        { id: "l2", alias: "campaign", disabled: false, created_at: "2026-09-02T00:00:00.000Z", source: "admin" },
        { id: "l1", alias: "g-on-p", disabled: false, created_at: "2026-09-01T00:00:00.000Z", source: "auto" },
      ],
      existing: { alias: "campaign" },
    });
    gateWith(client);
    const { res, done } = run("GET", { query: { kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID } });
    await done;
    expect(JSON.parse(res._getData()).data).toEqual([
      { id: "l2", alias: "campaign", disabled: false, createdAt: "2026-09-02T00:00:00.000Z", source: "admin", shared: true },
      { id: "l1", alias: "g-on-p", disabled: false, createdAt: "2026-09-01T00:00:00.000Z", source: "auto", shared: false },
    ]);
  });

  it("POST creates the link and queues nothing (the panel redraws the cards on the server)", async () => {
    const { client, calls } = makeClient({
      inserted: { id: "l3", alias: "jre-saylor", disabled: false, created_at: "2026-09-03T00:00:00.000Z", source: "admin" },
    });
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "jre-saylor" } });
    await done;
    expect(res._getStatusCode()).toBe(201);
    expect(calls.some((c) => c.table === "share_card_regen_queue")).toBe(false);
  });

  it("PATCH turns a link off, scoped to the page", async () => {
    const { client, calls } = makeClient({
      updated: [{ id: "l1", alias: "g-on-p", disabled: true, created_at: "2026-09-01T00:00:00.000Z", source: "auto" }],
    });
    gateWith(client);
    const { res, done } = run("PATCH", {
      body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "g-on-p", disabled: true },
    });
    await done;
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.message).toBe("Link turned off.");
    expect(body.data).toMatchObject({ alias: "g-on-p", disabled: true, source: "auto" });
    const upd = calls.find((c) => c.table === "url_aliases" && c.op === "update");
    expect(upd?.values).toEqual({ disabled: true });
    expect(upd?.eq).toEqual(
      expect.arrayContaining([["alias", "g-on-p"], ["entity_type", "nomination"], ["podcast_id", PODCAST_ID], ["profile_id", PROFILE_ID]]),
    );
  });

  it("PATCH on another page's alias answers 404", async () => {
    const { client } = makeClient({ updated: [] });
    gateWith(client);
    const { res, done } = run("PATCH", { body: { kind: "podcast", podcastId: PODCAST_ID, alias: "not-mine", disabled: true } });
    await done;
    expect(res._getStatusCode()).toBe(404);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "not_found" });
  });

  it("?check asks about the ALIAS across every page, not just this one", async () => {
    const { client, calls } = makeClient({ existing: null });
    gateWith(client);

    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID, check: "  JRE-Saylor  " } });
    await done;

    // Lowercased and trimmed before the lookup, and NOT narrowed by the entity —
    // the UNIQUE index is global, so a check scoped to one page would call a
    // taken alias free.
    expect(calls[0].eq).toEqual([["alias", "jre-saylor"]]);
    expect(JSON.parse(res._getData()).data).toEqual({ alias: "jre-saylor", available: true, reason: null });
  });

  it("?check reports a taken alias rather than 200-with-free", async () => {
    const { client } = makeClient({ existing: { id: "l1" } });
    gateWith(client);
    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID, check: "jre" } });
    await done;
    expect(JSON.parse(res._getData()).data).toEqual({ alias: "jre", available: false, reason: "taken" });
  });

  it("?check answers a malformed alias with 200 unavailable, never a 400", async () => {
    const { client, calls } = makeClient();
    gateWith(client);
    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID, check: "Not A Link!" } });
    await done;
    // The panel asks on every keystroke; a red error per character is not feedback.
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data).toEqual({ alias: "not a link!", available: false, reason: "format" });
    expect(calls).toHaveLength(0);
  });

  it("POST normalises the alias and takes created_by from the GATE", async () => {
    const { client, calls } = makeClient({
      inserted: { id: "l9", alias: "jre-saylor", disabled: false, created_at: "2026-08-18T00:00:00.000Z" },
    });
    gateWith(client);

    const { res, done } = run("POST", {
      body: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, alias: "  JRE-Saylor ", created_by: "someone-else" },
    });
    await done;

    const insert = calls.find((c) => c.op === "insert");
    expect(insert?.values).toEqual({
      alias: "jre-saylor",
      entity_type: "nomination",
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      created_by: "user-1",
    });
    expect(res._getStatusCode()).toBe(201);
  });

  it("POST rejects a badly shaped alias with a sentence a person can act on", async () => {
    const { client, calls } = makeClient();
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "podcast", podcastId: PODCAST_ID, alias: "no--double" } });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toMatch(/hyphen/i);
    expect(calls).toHaveLength(0);
  });

  it("POST answers a UNIQUE violation with 409 and the taken sentence", async () => {
    const { client } = makeClient({ error: { code: "23505", message: "duplicate key" } });
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "podcast", podcastId: PODCAST_ID, alias: "jre" } });
    await done;
    const body = JSON.parse(res._getData());
    expect(res._getStatusCode()).toBe(409);
    expect(body.message).toBe("That link is taken.");
    // The developer half never carries the driver's text.
    expect(body.error).toBe("alias_taken");
  });

  it("POST answers a deleted ref with 404, not 'try again'", async () => {
    // 23503: the page was removed while a panel was open. Retrying cannot work,
    // so the advice must not say to.
    const { client } = makeClient({ error: { code: "23503", message: "violates foreign key constraint" } });
    gateWith(client);
    const { res, done } = run("POST", { body: { kind: "podcast", podcastId: PODCAST_ID, alias: "jre" } });
    await done;
    const body = JSON.parse(res._getData());
    expect(res._getStatusCode()).toBe(404);
    expect(body.message).toMatch(/could not be identified/i);
    expect(body.error).toBe("entity_missing");
  });

  it("DELETE is scoped to the entity as well as the alias", async () => {
    const { client, calls } = makeClient({ deleted: [{ id: "l1" }] });
    gateWith(client);

    const { res, done } = run("DELETE", { query: { kind: "speaker", profile: PROFILE_ID, alias: "saylor" } });
    await done;

    const del = calls.find((c) => c.op === "delete");
    expect(del?.eq).toEqual(expect.arrayContaining([["alias", "saylor"], ["entity_type", "speaker"], ["profile_id", PROFILE_ID]]));
    expect(del?.is).toEqual([["podcast_id", null]]);
    expect(res._getStatusCode()).toBe(200);
  });

  it("DELETE of another page's link removes nothing and says so", async () => {
    const { client } = makeClient({ deleted: [] });
    gateWith(client);
    const { res, done } = run("DELETE", { query: { kind: "podcast", podcast: PODCAST_ID, alias: "saylor" } });
    await done;
    expect(res._getStatusCode()).toBe(404);
    expect(JSON.parse(res._getData()).message).toMatch(/not one of this page's links/i);
  });
});
