/**
 * The contract battery for the routes moved from `pages/api` to App Router route handlers
 * (docs/features/api/playbook.md §Route handlers). Every request runs through the OLD contract
 * (the handler served by Next's Pages API runtime) and the NEW one (the route handler), on the
 * demo backend reset before each side, and the two replies must be identical: status, headers
 * (CORS, Cache-Control, Set-Cookie, content type, ETag) and body.
 *
 * The standard battery covers, per route: anonymous and signed-in reads, writes with an empty
 * and an invalid body (validation), unauthenticated writes (auth), every other method (the
 * method guard), the CORS preflight and a bot caller. `extra` adds route-specific requests.
 */
import jwt from "jsonwebtoken";
import { IDS, seqId } from "@/mocks/demo/fixtures/ids";
import { getDemoStore } from "@/mocks/demo/store";
import { getSeededDemoClient } from "@/mocks/demo/appClient";
import { closeContractServer, compareContracts, type ContractInput, type PagesModule, type RouteModule } from "@/__tests__/helpers/apiRoute";

export interface RouteCase {
  /** The route as the ledger names it, e.g. `/api/v2/podcasts/[id]/pledge`. */
  url: string;
  /** Path params; defaults come from `SAMPLE_PARAMS` by name. */
  params?: Record<string, string>;
  /** A query string for the standard battery's reads, e.g. `?limit=5`. */
  query?: string;
  /** Route-specific requests, run through both contracts too. */
  extra?: (path: string) => ContractInput[];
  /** For a route rewritten natively: the Pages handler it replaced, kept as the oracle. */
  oracle?: () => PagesModule;
  /** Rows the route needs on top of the demo fixtures, added after every reset. */
  seed?: (table: (name: string) => Record<string, unknown>[]) => void;
}

const SAMPLE_PARAMS: Record<string, string> = {
  id: IDS.podcastJre,
  xHandle: "id_aa_carmack",
  handle: "id_aa_carmack",
  slug: "the-joe-rogan-experience",
  speakerId: IDS.profCarmack,
  catalystId: seqId(1102, 1),
  signatureId: seqId(201, 1),
  videoId: "00000000-0000-4000-8000-0000000000b1",
  commentId: seqId(802, 1),
  userId: IDS.voterMaya,
  username: "maya-chen-d3b000",
};

const MAYA = { id: IDS.voterMaya, email: "maya.chen@example.com" };
const COOKIE_SECRET = "contract-cookie-secret";

function signedIn(): Record<string, string> {
  const token = "demo-jwt." + Buffer.from(JSON.stringify({ sub: MAYA.id, email: MAYA.email })).toString("base64");
  const identity = jwt.sign({ profile_id: MAYA.id, email: MAYA.email, x_handle: "@mayabuilds" }, COOKIE_SECRET, { expiresIn: 3600 });
  return { authorization: `Bearer ${token}`, cookie: `dlogos_user=${identity}` };
}

let ip = 0;
const caller = () => ({ "x-forwarded-for": `10.20.${Math.floor(++ip / 250)}.${ip % 250}`, origin: "https://podcastshaper.com" });
const json = { "content-type": "application/json" };

export function standardBattery(path: string): ContractInput[] {
  const auth = signedIn();
  return [
    { method: "GET", path, headers: caller() },
    { method: "GET", path, headers: { ...caller(), ...auth } },
    { method: "POST", path, headers: { ...caller(), ...json }, body: "{}" },
    { method: "POST", path, headers: { ...caller(), ...json, ...auth }, body: "{}" },
    { method: "POST", path, headers: { ...caller(), ...json, ...auth }, body: "{not json" },
    { method: "PUT", path, headers: { ...caller(), ...json, ...auth }, body: "{}" },
    { method: "PATCH", path, headers: { ...caller(), ...json, ...auth }, body: "{}" },
    { method: "DELETE", path, headers: { ...caller(), ...json, ...auth }, body: "{}" },
    { method: "OPTIONS", path, headers: { ...caller(), "access-control-request-method": "POST" } },
    { method: "GET", path, headers: { ...caller(), "user-agent": "curl/8.4.0", origin: "https://evil.example" } },
  ];
}

export function concretePath(url: string, params: Record<string, string>): string {
  return url.replace(/\[(\w+)\]/g, (_, name: string) => encodeURIComponent(params[name]));
}

/** The path params a concrete path carries for a route template. */
function paramsFromPath(url: string, path: string): Record<string, string> {
  const template = url.split("/");
  const actual = path.split("?")[0].split("/");
  return Object.fromEntries(template.flatMap((seg, i) => (/^\[\w+\]$/.test(seg) ? [[seg.slice(1, -1), decodeURIComponent(actual[i])]] : [])));
}

function resetDemo(seed?: RouteCase["seed"]) {
  getSeededDemoClient();
  const store = getDemoStore();
  store.reset();
  seed?.((name) => store.table(name));
}

const ENV = {
  DEMO_MODE: "1",
  DLOGOS_USER_COOKIE_SECRET: COOKIE_SECRET,
  SUPABASE_JWT_SECRET: "contract-jwt-secret-contract-jwt-secret",
  STRIPE_SECRET_KEY: "sk_test_contract",
  STRIPE_WEBHOOK_SECRET: "whsec_contract",
  MUX_WEBHOOK_SECRET: "mux_contract",
  PRODUCT_API_KEY: "contract-product-key",
};

/** Sets the demo environment and cuts the network: an outbound call fails the same on both sides. */
export function contractEnvironment() {
  const saved: Record<string, string | undefined> = {};
  const realFetch = global.fetch;
  beforeAll(() => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    global.fetch = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    for (const level of ["log", "info", "warn", "error", "debug"] as const) jest.spyOn(console, level).mockImplementation(() => {});
  });
  afterAll(async () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    global.fetch = realFetch;
    jest.restoreAllMocks();
    await closeContractServer();
  });
}

function label(input: ContractInput) {
  const who = input.headers?.authorization ? "signed-in" : input.headers?.["user-agent"]?.startsWith("curl") ? "bot" : "anon";
  return `${input.method} ${input.path} (${who}${input.body ? `, body ${JSON.stringify(input.body.toString().slice(0, 40))}` : ""})`;
}

/** One test per route: the standard battery plus its extras, old contract = new contract. */
export function describeContracts(title: string, cases: RouteCase[]) {
  contractEnvironment();
  describe(title, () => {
    for (const c of cases) {
      it(`${c.url} answers exactly as it did on the Pages Router`, async () => {
        const dir = "@/app" + c.url;
         
        const mod = c.oracle?.() ?? (require(`${dir}/handler`) as PagesModule);
         
        const route = require(`${dir}/route`) as RouteModule;
        const params = Object.fromEntries((c.url.match(/\[(\w+)\]/g) ?? []).map((seg) => {
          const name = seg.slice(1, -1);
          return [name, c.params?.[name] ?? SAMPLE_PARAMS[name]];
        }));
        expect((route as { maxDuration?: number }).maxDuration).toBe((mod.config as { maxDuration?: number } | undefined)?.maxDuration);
        const path = concretePath(c.url, params);
        const inputs = [...standardBattery(path + (c.query ?? "")), ...(c.extra?.(path) ?? [])].map((i) => ({ ...i, params: paramsFromPath(c.url, i.path) }));
        for (const input of inputs) {
          const { pages, app } = await compareContracts(mod, route, input, () => resetDemo(c.seed));
          expect({ request: label(input), ...app }).toEqual({ request: label(input), ...pages });
        }
      }, 60_000);
    }
  });
}
