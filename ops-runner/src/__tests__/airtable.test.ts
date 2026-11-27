import { getRecord, updateRecord, findRecords } from "../services/airtable";
import type { AirtableDeps } from "../services/airtable/types";

function fakeDeps(response: unknown) {
  const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
  const deps: AirtableDeps = {
    async request(path, init) {
      calls.push({ path, init });
      return response as never;
    },
  };
  return { deps, calls };
}

describe("airtable service surface", () => {
  it("getRecord GETs /{table}/{recordId} and maps id/fields", async () => {
    const { deps, calls } = fakeDeps({ id: "rec1", fields: { Status: "HITL Review" }, createdTime: "t" });

    const out = await getRecord(deps, { table: "LITE_CANDIDATES", recordId: "rec1" });

    expect(calls[0].path).toBe("/LITE_CANDIDATES/rec1");
    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].init.body).toBeUndefined();
    expect(out).toEqual({ id: "rec1", fields: { Status: "HITL Review" }, createdTime: "t" });
  });

  it("url-encodes a table name with spaces", async () => {
    const { deps, calls } = fakeDeps({ id: "rec1", fields: {} });
    await getRecord(deps, { table: "Campaign Candidates", recordId: "rec1" });
    expect(calls[0].path).toBe("/Campaign%20Candidates/rec1");
  });

  it("updateRecord PATCHes /{table}/{recordId} with a fields wrapper (partial update)", async () => {
    const { deps, calls } = fakeDeps({ id: "rec1", fields: { Status: "Activated" } });

    const out = await updateRecord(deps, {
      table: "LITE_CANDIDATES",
      recordId: "rec1",
      fields: { Status: "Activated", "Linear URL": "https://linear.app/p1" },
    });

    expect(calls[0].path).toBe("/LITE_CANDIDATES/rec1");
    expect(calls[0].init.method).toBe("PATCH");
    expect(calls[0].init.body).toEqual({
      fields: { Status: "Activated", "Linear URL": "https://linear.app/p1" },
    });
    expect(out).toEqual({ id: "rec1", fields: { Status: "Activated" } });
  });

  it("findRecords GETs /{table}?filterByFormula=... and returns the records array", async () => {
    const { deps, calls } = fakeDeps({ records: [{ id: "rec1", fields: { Name: "x" } }] });

    const out = await findRecords(deps, {
      table: "NOMINATIONS",
      filterByFormula: '{Linear Project URL} = "https://linear.app/p1"',
    });

    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].path).toBe(
      `/NOMINATIONS?${new URLSearchParams({ filterByFormula: '{Linear Project URL} = "https://linear.app/p1"' }).toString()}`,
    );
    expect(out).toEqual([{ id: "rec1", fields: { Name: "x" } }]);
  });

  it("findRecords includes maxRecords when given", async () => {
    const { deps, calls } = fakeDeps({ records: [] });
    await findRecords(deps, { table: "NOMINATIONS", filterByFormula: "TRUE()", maxRecords: 1 });
    expect(calls[0].path).toContain("maxRecords=1");
  });

  it("findRecords returns an empty array when nothing matches", async () => {
    const { deps } = fakeDeps({ records: [] });
    const out = await findRecords(deps, { table: "NOMINATIONS", filterByFormula: "TRUE()" });
    expect(out).toEqual([]);
  });
});

describe("getAirtableClient", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("throws when unconfigured", () => {
    process.env = { ...OLD_ENV };
    delete process.env.AIRTABLE_ACCESS_TOKEN;
    delete process.env.AIRTABLE_BASE_ID;
    jest.resetModules();
    const { getAirtableClient } = require("../services/airtable");
    expect(() => getAirtableClient()).toThrow(/Airtable not configured/);
  });

  it("issues a Bearer request to the base URL and maps JSON on 2xx", async () => {
    process.env = { ...OLD_ENV, AIRTABLE_ACCESS_TOKEN: "pat_x", AIRTABLE_BASE_ID: "app123" };
    delete process.env.AIRTABLE_API_URL;
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: "rec1", fields: {} }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getAirtableClient } = require("../services/airtable");
      const deps = getAirtableClient();
      await deps.request("/LITE_CANDIDATES/rec1", { method: "GET" });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://api.airtable.com/v0/app123/LITE_CANDIDATES/rec1");
      expect(init.headers.authorization).toBe("Bearer pat_x");
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });

  it("throws a status-only error (no body leak) on a non-2xx response", async () => {
    process.env = { ...OLD_ENV, AIRTABLE_ACCESS_TOKEN: "pat_x", AIRTABLE_BASE_ID: "app123" };
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 422, json: async () => ({ secret: "leak" }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getAirtableClient } = require("../services/airtable");
      const deps = getAirtableClient();
      const err = await deps
        .request("/LITE_CANDIDATES/rec1", { method: "GET" })
        .then(() => null)
        .catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(/422/);
      expect(err.message).not.toMatch(/leak/);
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });
});
