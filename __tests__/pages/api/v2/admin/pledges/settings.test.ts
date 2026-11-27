import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/settings";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));

/**
 * The app config reads run on the Drizzle `db` now (services/appConfig): each is one
 * `select key, value from app_configs where key in (…)` resolved by key, so a db that answers
 * every row of the test's config store runs the real resolvers over the same rows the route's
 * Supabase writes land in.
 */
const mockConfig: { store: Map<string, string> } = { store: new Map() };
jest.mock("@/db/client", () => ({
  getDb: async () => ({
    select: () => ({
      from: () => ({ where: async () => Array.from(mockConfig.store, ([key, value]) => ({ key, value })) }),
    }),
  }),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown, message?: string) => ({
    success: true,
    data,
    message,
    error: null,
  }),
  errorResponse: (error: string, message?: string) => ({
    success: false,
    error,
    message,
    data: null,
  }),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const OVERRIDE_KEY = "pledge_beneficiary_freeze_override";

/**
 * The config table is stateful here on purpose: the round-trip test writes through the
 * PUT and then reads its answer back out of the same store, which is the only way to
 * catch a route that reports the request instead of the resolved row.
 */
interface FakeOrganization {
  id: string;
  name: string;
  ein: string | null;
  is_active: boolean;
  is_501c3_verified: boolean;
}

function makeSupabase(
  initial: Array<{ key: string; value: string }>,
  organizations: FakeOrganization[] = []
) {
  const store = new Map(initial.map((row) => [row.key, row.value]));
  mockConfig.store = store;
  const upserts: Array<Record<string, unknown>> = [];

  const client = {
    from: (table: string) => {
      if (table === "verified_organizations") {
        // Filters accumulate, so the route's own eligibility pre-check (which adds
        // is_active and is_501c3_verified) is actually exercised rather than waved
        // through -- that pre-check is what stops an ineligible global default.
        const filters: Array<[string, unknown]> = [];
        const chain: Record<string, unknown> = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          maybeSingle: () =>
            Promise.resolve({
              data:
                organizations.find((row) =>
                  filters.every(([column, value]) => (row as never as Record<string, unknown>)[column] === value)
                ) ?? null,
              error: null,
            }),
        };
        return chain;
      }

      const chain: Record<string, unknown> = {
        select: () => chain,
        in: (_column: string, keys: string[]) =>
          Promise.resolve({
            data: keys
              .filter((key) => store.has(key))
              .map((key) => ({ key, value: store.get(key) })),
            error: null,
          }),
        eq: (_column: string, key: string) =>
          Promise.resolve({
            data: store.has(key) ? [{ key, value: store.get(key) }] : [],
            error: null,
          }),
        upsert: (values: Record<string, unknown>) => {
          upserts.push(values);
          store.set(String(values.key), String(values.value));
          return Promise.resolve({ error: null });
        },
      };
      return chain;
    },
  };

  return { client, upserts, store };
}

const CHT: FakeOrganization = {
  id: "00000000-0000-4000-8000-0000000000c1",
  name: "Center For Humane Technology",
  ein: "823492182",
  is_active: true,
  is_501c3_verified: true,
};

const DEFAULT_KEY = "pledge_default_organization_id";

function gateWith(client: unknown) {
  (requireAdmin as jest.Mock).mockResolvedValue({
    adminEmail: "someone@dlogos.xyz",
    serviceClient: client,
  });
}

function makeReq(method: RequestMethod, body: Record<string, unknown> = {}) {
  return createMocks<NextApiRequest, NextApiResponse>({ method, body });
}

describe("/api/v2/admin/pledges/settings", () => {
  beforeEach(() => jest.clearAllMocks());

  it("does nothing at all when the admin gate refuses", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: true });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getData()).toBe("");
  });

  it("round-trips the override on a non-production database", async () => {
    const { client, upserts, store } = makeSupabase([{ key: "environment", value: "testnet" }]);
    gateWith(client);

    const read = makeReq("GET" as RequestMethod);
    await handler(read.req, read.res);
    expect(JSON.parse(read.res._getData()).data).toEqual({
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
      default_organization_id: null,
      default_organization: null,
      pledge_saving_enabled: false,
      pledge_charging_enabled: false,
      pledge_enabled_by_default: false,
    });

    const write = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: true });
    await handler(write.req, write.res);

    expect(write.res._getStatusCode()).toBe(200);
    expect(upserts[0]).toMatchObject({ key: OVERRIDE_KEY, value: "true" });
    // Re-read, not an echo: the resolver decides what the row now means.
    expect(JSON.parse(write.res._getData()).data.beneficiary_freeze_override).toBe(true);

    const back = makeReq("GET" as RequestMethod);
    await handler(back.req, back.res);
    expect(JSON.parse(back.res._getData()).data.beneficiary_freeze_override).toBe(true);

    const off = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: false });
    await handler(off.req, off.res);
    expect(store.get(OVERRIDE_KEY)).toBe("false");
    expect(JSON.parse(off.res._getData()).data.beneficiary_freeze_override).toBe(false);
  });

  /**
   * The refusal is here as well as in the resolver and the trigger. Production already
   * IGNORES the row, so writing it would be harmless — and that is the problem: an admin
   * would see the switch flip, believe the freeze was lifted, and be told nothing when
   * the database refused anyway.
   */
  it("REFUSES to write the override in production, and writes nothing", async () => {
    const { client, upserts } = makeSupabase([{ key: "environment", value: "production" }]);
    gateWith(client);
    const { req, res } = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: true });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(JSON.parse(res._getData()).error).toBe("override_unavailable_in_production");
    expect(upserts).toHaveLength(0);
  });

  it("refuses in production even when the environment row is missing", async () => {
    // Absent is production, so an unlabelled database cannot be unlocked by accident.
    const { client, upserts } = makeSupabase([]);
    gateWith(client);
    const { req, res } = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: true });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(upserts).toHaveLength(0);
  });

  it("reports the override as unavailable in production rather than offering a dead switch", async () => {
    const { client } = makeSupabase([
      { key: "environment", value: "production" },
      { key: OVERRIDE_KEY, value: "true" },
    ]);
    gateWith(client);
    const { req, res } = makeReq("GET" as RequestMethod);

    await handler(req, res);

    expect(JSON.parse(res._getData()).data).toEqual({
      environment: "production",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: false,
      default_organization_id: null,
      default_organization: null,
      pledge_saving_enabled: false,
      pledge_charging_enabled: false,
      pledge_enabled_by_default: false,
    });
  });

  /**
   * THE GLOBAL DEFAULT (last tier of the resolver chain).
   *
   * It lives on this route rather than on the beneficiaries route because it names no
   * podcast and no nominee, and a schema requiring a podcast id would need a sentinel
   * for "everywhere".
   */
  describe("global default beneficiary", () => {
    it("round-trips the default and reads the organization back", async () => {
      const { client, upserts } = makeSupabase([{ key: "environment", value: "testnet" }], [CHT]);
      gateWith(client);

      const write = makeReq("PUT" as RequestMethod, { default_organization_id: CHT.id });
      await handler(write.req, write.res);

      expect(write.res._getStatusCode()).toBe(200);
      expect(upserts[0]).toMatchObject({ key: DEFAULT_KEY, value: CHT.id });

      const body = JSON.parse(write.res._getData()).data;
      expect(body.default_organization_id).toBe(CHT.id);
      // Read back rather than echoed, so the pane can name it and say whether it
      // still qualifies.
      expect(body.default_organization).toEqual({
        id: CHT.id,
        name: CHT.name,
        ein: CHT.ein,
        eligible: true,
      });

      const back = makeReq("GET" as RequestMethod);
      await handler(back.req, back.res);
      expect(JSON.parse(back.res._getData()).data.default_organization_id).toBe(CHT.id);
    });

    it("clears the default on an explicit null, and says pledging stops falling back", async () => {
      const { client, store } = makeSupabase(
        [
          { key: "environment", value: "testnet" },
          { key: DEFAULT_KEY, value: CHT.id },
        ],
        [CHT]
      );
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { default_organization_id: null });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      // Emptied rather than deleted: the resolver rejects any non-uuid, so "" reads
      // as no default while the key stays visible to anyone reading app_configs.
      expect(store.get(DEFAULT_KEY)).toBe("");
      expect(JSON.parse(res._getData()).data.default_organization_id).toBeNull();
    });

    /**
     * Enforced at SET time as well as at resolve time. The resolver ignores an
     * ineligible default silently and fail-safe, so without this an operator would
     * learn about it only when every unassigned nomination stopped taking pledges.
     */
    it("refuses an organization that is not active and 501(c)(3)-verified", async () => {
      const ineligible = { ...CHT, is_501c3_verified: false };
      const { client, upserts } = makeSupabase(
        [{ key: "environment", value: "testnet" }],
        [ineligible]
      );
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, {
        default_organization_id: ineligible.id,
      });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(JSON.parse(res._getData()).error).toBe("organization_unavailable");
      expect(upserts).toHaveLength(0);
    });

    /**
     * PRODUCTION MAY SET THE DEFAULT. The 403 belongs to the freeze override alone --
     * that is an escape hatch from a rule, this is a configured recipient, and
     * production is where it matters most.
     */
    it("writes the default in production, where the override is refused", async () => {
      const { client, upserts } = makeSupabase(
        [{ key: "environment", value: "production" }],
        [CHT]
      );
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { default_organization_id: CHT.id });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(upserts[0]).toMatchObject({ key: DEFAULT_KEY, value: CHT.id });
    });

    /** One PUT, one row. Setting the default must not move the freeze override. */
    it("leaves the freeze override untouched when only the default is named", async () => {
      const { client, upserts } = makeSupabase(
        [
          { key: "environment", value: "testnet" },
          { key: OVERRIDE_KEY, value: "true" },
        ],
        [CHT]
      );
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { default_organization_id: CHT.id });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(upserts.map((row) => row.key)).toEqual([DEFAULT_KEY]);
      expect(JSON.parse(res._getData()).data.beneficiary_freeze_override).toBe(true);
    });

    it("rejects a body naming neither field, and one whose id is not a uuid", async () => {
      const empty = makeSupabase([{ key: "environment", value: "testnet" }], [CHT]);
      gateWith(empty.client);
      const nothing = makeReq("PUT" as RequestMethod, {});
      await handler(nothing.req, nothing.res);
      expect(nothing.res._getStatusCode()).toBe(400);
      expect(empty.upserts).toHaveLength(0);

      const garbage = makeSupabase([{ key: "environment", value: "testnet" }], [CHT]);
      gateWith(garbage.client);
      const bad = makeReq("PUT" as RequestMethod, { default_organization_id: "humanetech" });
      await handler(bad.req, bad.res);
      expect(bad.res._getStatusCode()).toBe(400);
      expect(garbage.upserts).toHaveLength(0);
    });
  });

  /**
   * THE SAVING SWITCH (`pledge_saving_enabled`). Before this, production could only turn
   * pledging on with SQL against the live database. Charging is reported, never written:
   * moving money stays a decision outside the admin UI.
   */
  describe("pledge saving switch", () => {
    const SAVING_KEY = "pledge_saving_enabled";
    const CHARGING_KEY = "pledge_charging_enabled";

    it("turns saving on in production, writes only that row, and reads it back", async () => {
      const { client, upserts } = makeSupabase([
        { key: "environment", value: "production" },
        { key: SAVING_KEY, value: "false" },
        { key: CHARGING_KEY, value: "false" },
      ]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { saving_enabled: true });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(upserts.map((row) => [row.key, row.value])).toEqual([[SAVING_KEY, "true"]]);
      const body = JSON.parse(res._getData());
      expect(body.data.pledge_saving_enabled).toBe(true);
      expect(body.data.pledge_charging_enabled).toBe(false);
      expect(body.message).toMatch(/^Pledging is on\./);
      expect(body.message).not.toMatch(/!|\u2014/);
    });

    it("pauses saving and says pledges already saved are kept", async () => {
      const { client, store } = makeSupabase([
        { key: "environment", value: "production" },
        { key: SAVING_KEY, value: "true" },
      ]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { saving_enabled: false });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(store.get(SAVING_KEY)).toBe("false");
      const body = JSON.parse(res._getData());
      expect(body.data.pledge_saving_enabled).toBe(false);
      expect(body.message).toMatch(/^Pledging is paused\./);
    });

    it("never writes the charging switch, even when the body names it", async () => {
      const { client, upserts } = makeSupabase([{ key: "environment", value: "production" }]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, {
        saving_enabled: true,
        charging_enabled: true,
      });
      await handler(req, res);

      expect(upserts.some((row) => row.key === CHARGING_KEY)).toBe(false);
    });

    it("rejects a saving value that is not a boolean", async () => {
      const { client, upserts } = makeSupabase([{ key: "environment", value: "production" }]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { saving_enabled: "true" });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(upserts).toHaveLength(0);
    });
  });

  /**
   * THE DEFAULT SWITCH (`pledge_enabled_by_default`, 2026-10-12): what a show with no
   * pledging switch of its own gets. Allowed in production, where it matters.
   */
  describe("pledging on by default", () => {
    const DEFAULT_KEY = "pledge_enabled_by_default";

    it("turns the default on in production, writes only that row, and reads it back", async () => {
      const { client, upserts } = makeSupabase([{ key: "environment", value: "production" }]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { enabled_by_default: true });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(upserts.map((row) => [row.key, row.value])).toEqual([[DEFAULT_KEY, "true"]]);
      const body = JSON.parse(res._getData());
      expect(body.data.pledge_enabled_by_default).toBe(true);
      expect(body.message).toMatch(/every show/i);
      expect(body.message).not.toMatch(/!|\u2014/);
    });

    it("turns it off and says shows switched on keep taking pledges", async () => {
      const { client, store } = makeSupabase([
        { key: "environment", value: "production" },
        { key: DEFAULT_KEY, value: "true" },
      ]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { enabled_by_default: false });
      await handler(req, res);

      expect(store.get(DEFAULT_KEY)).toBe("false");
      const body = JSON.parse(res._getData());
      expect(body.data.pledge_enabled_by_default).toBe(false);
      expect(body.message).toMatch(/switched on/i);
    });

    it("rejects a default value that is not a boolean", async () => {
      const { client, upserts } = makeSupabase([{ key: "environment", value: "production" }]);
      gateWith(client);

      const { req, res } = makeReq("PUT" as RequestMethod, { enabled_by_default: "true" });
      await handler(req, res);

      expect(res._getStatusCode()).toBe(400);
      expect(upserts).toHaveLength(0);
    });
  });

  it("rejects a body that is not a boolean flag", async () => {
    const { client, upserts } = makeSupabase([{ key: "environment", value: "testnet" }]);
    gateWith(client);
    const { req, res } = makeReq("PUT" as RequestMethod, { beneficiary_freeze_override: "true" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(upserts).toHaveLength(0);
  });
});
