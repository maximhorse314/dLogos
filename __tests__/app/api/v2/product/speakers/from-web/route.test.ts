/** @jest-environment node */
/**
 * POST /api/v2/product/speakers/from-web through its App Router handler: the bearer gate, the body,
 * the reply's shape for each outcome. The search and the mint run in `services/webPeopleSearch`
 * (`mintPersonByName`; its search and pick rules are tested there).
 */
jest.mock("@/db/client", () => ({ getDb: jest.fn(async () => ({})) }));
jest.mock("@/services/webPeopleSearch", () => ({ mintPersonByName: jest.fn() }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), after: (task: () => unknown) => afterQueue.push(task) }));
const indexPerson = jest.fn(async () => true);
jest.mock("@/services/search", () => ({ indexPerson: (...a: unknown[]) => indexPerson(...(a as [])) }));

import { AppError } from "@/lib/errors";
import { mintPersonByName } from "@/services/webPeopleSearch";
import * as route from "@/app/api/v2/product/speakers/from-web/route";

const KEY = "product-key";
let ip = 0;
const post = (body: unknown, auth = `Bearer ${KEY}`) =>
  new Request("https://dlogos.xyz/api/v2/product/speakers/from-web", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: auth, "x-forwarded-for": `50.0.0.${++ip}` },
    body: JSON.stringify(body),
  });

const person = (name: string, key: string) => ({ name, headline: "h", profiles: [], person_key: key });
const profile = { id: "p1", slug: "ada-lovelace", first_name: "Ada", last_name: "Lovelace", x_handle: "@ada" };
const search = { search_id: "s1", query: "ada lovelace", provider: "gemini", cached: false, people: [] };

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  process.env.PRODUCT_API_KEY = KEY;
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("refuses a missing or wrong key before reading the body", async () => {
  expect((await route.POST(post({ name: "Ada" }, ""))).status).toBe(401);
  expect((await route.POST(post({ name: "Ada" }, "Bearer nope"))).status).toBe(401);
  expect(mintPersonByName).not.toHaveBeenCalled();
});

it("refuses a body without a usable name", async () => {
  const res = await route.POST(post({ name: "A" }));
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ success: false, error: "invalid_input", message: "Send a JSON body with a name of 2 to 80 characters." });
});

it("a created page comes back with its URL, the pick and the alternatives", async () => {
  (mintPersonByName as jest.Mock).mockResolvedValue({ search, person: person("Ada Lovelace", "k1"), alternatives: [person("Ada L.", "k2")], create: { created: true, profile } });
  const res = await route.POST(post({ name: "Ada Lovelace" }));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body).toMatchObject({ success: true, message: "Speaker page created.", data: { status: "created", profile: { slug: "ada-lovelace", name: "Ada Lovelace" } } });
  expect(body.data.url).toMatch(/\/profiles\/ada-lovelace$/);
  expect(body.data.search.alternatives).toEqual([{ name: "Ada L.", headline: "h", person_key: "k2" }]);
  expect(mintPersonByName).toHaveBeenCalledWith({}, { name: "Ada Lovelace", personKey: undefined, force: undefined, provider: undefined, surface: "product_api" });
  // The new person is indexed for search after the reply.
  expect(indexPerson).not.toHaveBeenCalled();
  await Promise.all(afterQueue.map((task) => task()));
  expect(indexPerson).toHaveBeenCalledWith(profile);
});

it("same-name profiles are needs_review, with each match's URL and no page", async () => {
  (mintPersonByName as jest.Mock).mockResolvedValue({ search, person: person("Ada Lovelace", "k1"), alternatives: [], create: { created: false, profile: null, existing_candidates: [profile] } });
  const body = await (await route.POST(post({ name: "Ada Lovelace" }))).json();
  expect(body.data).toMatchObject({ status: "needs_review", url: null, profile: null, matches: [{ slug: "ada-lovelace" }] });
  expect(afterQueue).toHaveLength(0);
});

it("nobody found is a 404 naming the query", async () => {
  (mintPersonByName as jest.Mock).mockRejectedValue(new AppError("no_web_results"));
  const res = await route.POST(post({ name: "Nobody Atall" }));
  expect(res.status).toBe(404);
  expect(await res.json()).toMatchObject({ error: "no_web_results", message: "The web search found nobody for \"Nobody Atall\". Try their full name." });
});
