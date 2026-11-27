import { toApiSlug, createList, findList, ensureList, splitFullName, upsertPerson, upsertCompany, addRecordToList, listEntries, isRecordInList, createAttribute, createStatus } from "../services/attio";
import type { AttioDeps } from "../services/attio/types";

function fakeDeps(response: unknown) {
  const calls: { path: string; init: { method: string; body?: unknown } }[] = [];
  const deps: AttioDeps = {
    async request(path, init) {
      calls.push({ path, init });
      return response as never;
    },
  };
  return { deps, calls };
}

describe("toApiSlug", () => {
  it("snake_cases arbitrary names", () => {
    expect(toApiSlug("Elon Musk x Lex Fridman")).toBe("elon_musk_x_lex_fridman");
    expect(toApiSlug("SPEAKER-NAME × PODCAST")).toBe("speaker_name_podcast");
  });
  it("trims and collapses separators", () => {
    expect(toApiSlug("  Hello   World  ")).toBe("hello_world");
  });
});

describe("attio service surface", () => {
  it("createList POSTs /v2/lists with the data wrapper and maps the composite id", async () => {
    const { deps, calls } = fakeDeps({
      data: { id: { list_id: "L1" }, api_slug: "campaign_x", name: "Campaign X" },
    });

    const out = await createList(deps, { name: "Campaign X" });

    expect(calls[0].path).toBe("/v2/lists");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({
      data: {
        name: "Campaign X",
        api_slug: "campaign_x", // derived via toApiSlug
        parent_object: "people",
        // "full-access" — the only workspace_access value the dLogos Attio plan
        // accepts (see the doc comment on createList).
        workspace_access: "full-access",
        workspace_member_access: [],
      },
    });
    expect(out).toEqual({ id: "L1", apiSlug: "campaign_x", name: "Campaign X" });
  });

  it("createList honors an explicit apiSlug and parentObject", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { list_id: "L2" }, api_slug: "my_slug", name: "N" } });
    await createList(deps, { name: "N", apiSlug: "my_slug", parentObject: "companies" });
    const body = calls[0].init.body as { data: Record<string, unknown> };
    expect(body.data.api_slug).toBe("my_slug");
    expect(body.data.parent_object).toBe("companies");
  });

  it("findList GETs /v2/lists/{slug} and maps the composite id", async () => {
    const { deps, calls } = fakeDeps({
      data: { id: { list_id: "L1" }, api_slug: "campaign_x", name: "Campaign X" },
    });

    const out = await findList(deps, "campaign_x");

    expect(calls[0].path).toBe("/v2/lists/campaign_x");
    expect(calls[0].init.method).toBe("GET");
    expect(out).toEqual({ id: "L1", apiSlug: "campaign_x", name: "Campaign X" });
  });

  it("findList returns null on a 404 rather than throwing", async () => {
    const deps: AttioDeps = {
      async request() {
        throw new Error("Attio API GET /v2/lists/nope failed: 404");
      },
    };
    expect(await findList(deps, "nope")).toBeNull();
  });

  it("findList re-throws a non-404 error", async () => {
    const deps: AttioDeps = {
      async request() {
        throw new Error("Attio API GET /v2/lists/x failed: 500");
      },
    };
    await expect(findList(deps, "x")).rejects.toThrow(/500/);
  });

  it("ensureList returns the existing list without creating one when found", async () => {
    let createCalled = false;
    const deps: AttioDeps = {
      async request(path, init) {
        if (init.method === "GET") {
          return { data: { id: { list_id: "L1" }, api_slug: "campaign_x", name: "Campaign X" } } as never;
        }
        createCalled = true;
        throw new Error("should not create");
      },
    };
    const out = await ensureList(deps, { name: "Campaign X" });
    expect(out).toEqual({ id: "L1", apiSlug: "campaign_x", name: "Campaign X" });
    expect(createCalled).toBe(false);
  });

  it("ensureList creates the list when none is found", async () => {
    const calls: string[] = [];
    const deps: AttioDeps = {
      async request(path, init) {
        calls.push(init.method);
        if (init.method === "GET") throw new Error("Attio API GET /v2/lists/campaign_x failed: 404");
        return { data: { id: { list_id: "L2" }, api_slug: "campaign_x", name: "Campaign X" } } as never;
      },
    };
    const out = await ensureList(deps, { name: "Campaign X" });
    expect(calls).toEqual(["GET", "POST"]);
    expect(out).toEqual({ id: "L2", apiSlug: "campaign_x", name: "Campaign X" });
  });

  it("createAttribute POSTs with the required-even-when-default fields and maps the composite id", async () => {
    const { deps, calls } = fakeDeps({
      data: { id: { attribute_id: "A1" }, api_slug: "stage" },
    });

    const out = await createAttribute(deps, { listId: "L1", title: "Stage", apiSlug: "stage", type: "status" });

    expect(calls[0].path).toBe("/v2/lists/L1/attributes");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({
      data: {
        title: "Stage",
        api_slug: "stage",
        type: "status",
        description: "",
        is_required: false,
        is_unique: false,
        is_multiselect: false,
        config: {},
      },
    });
    expect(out).toEqual({ attributeId: "A1", apiSlug: "stage" });
  });

  it("createAttribute derives api_slug from the title when omitted, and passes through a currency config", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { attribute_id: "A2" }, api_slug: "estimated_contract_value" } });

    await createAttribute(deps, {
      listId: "L1",
      title: "Estimated contract value",
      type: "currency",
      config: { currency: { default_currency_code: "USD", display_type: "narrowSymbol" } },
    });

    const body = calls[0].init.body as { data: Record<string, unknown> };
    expect(body.data.api_slug).toBe("estimated_contract_value");
    expect(body.data.config).toEqual({ currency: { default_currency_code: "USD", display_type: "narrowSymbol" } });
  });

  it("createStatus POSTs a status option and maps status_id", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { status_id: "S1" } } });

    const out = await createStatus(deps, { listId: "L1", attributeSlug: "stage", title: "Prospecting" });

    expect(calls[0].path).toBe("/v2/lists/L1/attributes/stage/statuses");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({ data: { title: "Prospecting" } });
    expect(out).toEqual({ statusId: "S1" });
  });

  it("upsertPerson PUTs by email with the matching_attribute query and maps record_id", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "R1" } } });

    const out = await upsertPerson(deps, { email: "a@b.com", firstName: "Ada", lastName: "Lovelace" });

    expect(calls[0].path).toBe("/v2/objects/people/records?matching_attribute=email_addresses");
    expect(calls[0].init.method).toBe("PUT");
    expect(calls[0].init.body).toMatchObject({
      data: {
        values: {
          email_addresses: [{ email_address: "a@b.com" }],
          name: [{ first_name: "Ada", last_name: "Lovelace", full_name: "Ada Lovelace" }],
        },
      },
    });
    expect(out).toEqual({ recordId: "R1" });
  });

  it("upsertPerson omits the name array when no name is given", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "R2" } } });
    await upsertPerson(deps, { email: "x@y.com" });
    const values = (calls[0].init.body as { data: { values: Record<string, unknown> } }).data.values;
    expect(values.email_addresses).toEqual([{ email_address: "x@y.com" }]);
    expect(values.name).toBeUndefined();
  });

  it("upsertPerson splits a bare fullName into first_name/last_name (both keys always present)", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "R4" } } });
    await upsertPerson(deps, { email: "naval@x.com", fullName: "Naval Ravikant" });
    const values = (calls[0].init.body as { data: { values: Record<string, unknown> } }).data.values;
    expect(values.name).toEqual([{ first_name: "Naval", last_name: "Ravikant", full_name: "Naval Ravikant" }]);
  });

  it("upsertPerson splits a single-word fullName into {firstName: name, lastName: ''}", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "R5" } } });
    await upsertPerson(deps, { email: "prince@x.com", fullName: "Prince" });
    const values = (calls[0].init.body as { data: { values: Record<string, unknown> } }).data.values;
    expect(values.name).toEqual([{ first_name: "Prince", last_name: "", full_name: "Prince" }]);
  });

  it("upsertPerson passes through description/jobTitle/companyRecordId when given", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "R6" } } });
    await upsertPerson(deps, {
      email: "a@b.com",
      fullName: "Ada Lovelace",
      description: "Great fit because X",
      jobTitle: "Mathematician",
      companyRecordId: "COMPANY1",
    });
    const values = (calls[0].init.body as { data: { values: Record<string, unknown> } }).data.values;
    expect(values.description).toBe("Great fit because X");
    expect(values.job_title).toBe("Mathematician");
    expect(values.company).toEqual([{ target_object: "companies", target_record_id: "COMPANY1" }]);
  });

  it("upsertCompany PUTs by domain with the matching_attribute query and maps record_id", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { record_id: "C1" } } });

    const out = await upsertCompany(deps, { domain: "example.com", name: "Example Co", description: "A company" });

    expect(calls[0].path).toBe("/v2/objects/companies/records?matching_attribute=domains");
    expect(calls[0].init.method).toBe("PUT");
    expect(calls[0].init.body).toMatchObject({
      data: { values: { domains: [{ domain: "example.com" }], name: "Example Co", description: "A company" } },
    });
    expect(out).toEqual({ recordId: "C1" });
  });

  it("addRecordToList POSTs /v2/lists/{list}/entries and maps entry_id", async () => {
    const { deps, calls } = fakeDeps({ data: { id: { entry_id: "E1" } } });

    const out = await addRecordToList(deps, { listId: "L1", recordId: "R1" });

    expect(calls[0].path).toBe("/v2/lists/L1/entries");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toMatchObject({
      data: { parent_record_id: "R1", parent_object: "people", entry_values: {} },
    });
    expect(out).toEqual({ entryId: "E1" });
  });

  it("listEntries POSTs /v2/lists/{list}/entries/query and maps parent_record_id", async () => {
    const { deps, calls } = fakeDeps({
      data: [
        { id: { entry_id: "E1" }, parent_record_id: "R1" },
        { id: { entry_id: "E2" }, parent_record_id: "R2" },
      ],
    });

    const out = await listEntries(deps, "L1");

    expect(calls[0].path).toBe("/v2/lists/L1/entries/query");
    expect(calls[0].init.method).toBe("POST");
    expect(out).toEqual([
      { entryId: "E1", parentRecordId: "R1" },
      { entryId: "E2", parentRecordId: "R2" },
    ]);
  });

  it("isRecordInList is true only when the record already has an entry", async () => {
    const { deps } = fakeDeps({ data: [{ id: { entry_id: "E1" }, parent_record_id: "R1" }] });
    expect(await isRecordInList(deps, "L1", "R1")).toBe(true);
    expect(await isRecordInList(deps, "L1", "R2")).toBe(false);
  });
});

describe("splitFullName", () => {
  it("splits on the first space", () => {
    expect(splitFullName("Naval Ravikant")).toEqual({ firstName: "Naval", lastName: "Ravikant" });
  });
  it("keeps everything after the first space as the last name", () => {
    expect(splitFullName("Mary Jane Watson")).toEqual({ firstName: "Mary", lastName: "Jane Watson" });
  });
  it("falls back to an empty last name for a single word", () => {
    expect(splitFullName("Prince")).toEqual({ firstName: "Prince", lastName: "" });
  });
});

describe("getAttioClient", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("throws when unconfigured", () => {
    process.env = { ...OLD_ENV };
    delete process.env.ATTIO_API_KEY;
    jest.resetModules();
    const { getAttioClient } = require("../services/attio");
    expect(() => getAttioClient()).toThrow(/Attio not configured/);
  });

  it("issues a Bearer request to api.attio.com and maps JSON on 2xx", async () => {
    process.env = { ...OLD_ENV, ATTIO_API_KEY: "att_key" };
    delete process.env.ATTIO_API_URL;
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { id: { list_id: "L" } } }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getAttioClient } = require("../services/attio");
      const deps = getAttioClient();
      await deps.request("/v2/lists", { method: "POST", body: { data: {} } });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://api.attio.com/v2/lists");
      expect(init.headers.authorization).toBe("Bearer att_key");
      expect(init.headers["content-type"]).toBe("application/json");
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });

  it("throws a status-only error (no body leak) on a non-2xx response", async () => {
    process.env = { ...OLD_ENV, ATTIO_API_KEY: "att_key" };
    jest.resetModules();
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 403, json: async () => ({ secret: "leak" }) });
    const realFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
    try {
      const { getAttioClient } = require("../services/attio");
      const deps = getAttioClient();
      const err = await deps
        .request("/v2/lists", { method: "POST", body: {} })
        .then(() => null)
        .catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(/403/);
      expect(err.message).not.toMatch(/leak/);
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = realFetch;
    }
  });
});
