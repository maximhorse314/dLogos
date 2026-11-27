/**
 * Test harness for API routes moved from `pages/api` to App Router route handlers
 * (docs/features/api/playbook.md §Route handlers). Tests that use it run in the node
 * environment (`@jest-environment node`) for the Fetch API globals.
 *
 * - `pagesRuntime(mod, input)`: the OLD contract. Runs a Pages API module through Next's own
 *   Pages API runtime (`apiResolver`) behind a real HTTP server, exactly as `next start` did.
 * - `callRoute(route, input)`: the NEW contract. Calls the route module's method export.
 * - `compareContracts(...)`: both, normalised, for `expect(...).toEqual(...)`.
 * - `routeAsPagesHandler(route)`: lets an existing `handler(req, res)` test (node-mocks-http or a
 *   hand-rolled mock) drive the route handler instead, unchanged.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import querystring from "node:querystring";
import type { NextApiRequest, NextApiResponse } from "next";
import { apiResolver } from "next/dist/server/api-utils/node/api-resolver";

type Method = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";
type RouteFn = (request: Request, context: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;
export type RouteModule = Partial<Record<Method, RouteFn>>;
export type PagesModule = { default: (req: any, res: any) => unknown; config?: unknown };

export interface ContractInput {
  method: Method;
  /** Path and query, e.g. `/api/v2/podcasts/abc/pledge?x=1`. */
  path: string;
  params?: Record<string, string | string[]>;
  headers?: Record<string, string>;
  body?: string | Buffer;
}

export interface ContractOutput {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const UNCOMPARED_HEADERS = new Set(["date", "connection", "keep-alive", "transfer-encoding", "content-length"]);

function pickHeaders(entries: Iterable<[string, string]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Array.from(entries)) {
    const key = k.toLowerCase();
    if (UNCOMPARED_HEADERS.has(key)) continue;
    out[key] = out[key] !== undefined ? `${out[key]}, ${v}` : v;
  }
  return out;
}

let server: http.Server | null = null;
let current: { mod: PagesModule; params: Record<string, string | string[]>; seen?: http.IncomingHttpHeaders } | null = null;

async function ensureServer(): Promise<number> {
  if (!server) {
    server = http.createServer((req, res) => {
      const active = current!;
      active.seen = { ...req.headers };
      const search = (req.url ?? "").split("?")[1] ?? "";
      const query = { ...querystring.parse(search), ...active.params };
      // A handler that throws after answering makes the runtime's own error reply fail
      // ("write after end"); the client already has its reply, so this server ignores it.
      res.on("error", () => {});
      apiResolver(req, res, query, active.mod, { previewModeId: "", previewModeEncryptionKey: "", previewModeSigningKey: "", dev: false } as any, false, false, "/api").catch(() => {});
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  }
  return (server.address() as AddressInfo).port;
}

export async function closeContractServer() {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 25));

/** The old contract: the Pages API runtime serving `mod`. Returns the reply and the headers it received. */
export async function pagesRuntime(mod: PagesModule, input: ContractInput): Promise<ContractOutput & { requestHeaders: http.IncomingHttpHeaders }> {
  const port = await ensureServer();
  current = { mod, params: input.params ?? {} };
  const out = await new Promise<ContractOutput>((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: input.path, method: input.method, headers: { "user-agent": "Mozilla/5.0 (contract test)", ...(input.body !== undefined && { "content-length": String(Buffer.byteLength(input.body)) }), ...input.headers }, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const pairs: [string, string][] = [];
          for (let i = 0; i < res.rawHeaders.length; i += 2) pairs.push([res.rawHeaders[i], res.rawHeaders[i + 1]]);
          resolve({ status: res.statusCode ?? 0, headers: pickHeaders(pairs), body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    if (input.body !== undefined) req.write(input.body);
    req.end();
  });
  await settle();
  return { ...out, requestHeaders: current.seen ?? {} };
}

/** The new contract: the route handler, given the same request headers the Pages server saw. */
export async function callRoute(route: RouteModule, input: ContractInput, requestHeaders?: http.IncomingHttpHeaders): Promise<ContractOutput> {
  const fn = route[input.method];
  if (!fn) throw new Error(`route has no ${input.method} export`);
  const headers = new Headers();
  const source = requestHeaders ?? { host: "127.0.0.1", "user-agent": "Mozilla/5.0 (contract test)", ...input.headers };
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined || k === "connection" || k === "transfer-encoding") continue;
    headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  }
  const host = headers.get("host") ?? "127.0.0.1";
  const hasBody = input.body !== undefined && input.method !== "GET" && input.method !== "HEAD";
  const request = new Request(`http://${host}${input.path}`, {
    method: input.method,
    headers,
    body: hasBody ? (input.body as BodyInit) : undefined,
    // @ts-expect-error undici needs this for a streamed body
    duplex: hasBody ? "half" : undefined,
  });
  const response = await fn(request, { params: Promise.resolve(input.params ?? {}) });
  const body = Buffer.from(await response.arrayBuffer()).toString("utf8");
  const pairs: [string, string][] = [];
  response.headers.forEach((v, k) => pairs.push([k, v]));
  await settle();
  return { status: response.status, headers: pickHeaders(pairs), body };
}

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})/g;

/** Masks values a handler generates per call (timestamps, timings), and the ETag computed over them. */
function mask(out: ContractOutput, etagComparable: boolean): ContractOutput {
  const headers = { ...out.headers };
  if (!etagComparable && headers.etag) headers.etag = "<etag>";
  if (headers["server-timing"]) headers["server-timing"] = headers["server-timing"].replace(/dur=[\d.]+/g, "dur=<ms>");
  return { status: out.status, headers, body: out.body.replace(ISO, "<ts>") };
}

/** Runs one request through both contracts. `beforeEach` runs before each side (reset fixtures). */
export async function compareContracts(mod: PagesModule, route: RouteModule, input: ContractInput, beforeEach?: () => void | Promise<void>) {
  await beforeEach?.();
  const { requestHeaders, ...pages } = await pagesRuntime(mod, input);
  await beforeEach?.();
  const app = await callRoute(route, input, requestHeaders);
  const sameBody = pages.body === app.body;
  return { pages: mask(pages, sameBody), app: mask(app, sameBody) };
}

/**
 * An existing Pages handler test, pointed at the route handler: the mock request becomes a Web
 * `Request` (its `query` passed as the route params, so the handler's `req.query` is unchanged),
 * and the `Response` is written back through the mock's own `status`/`setHeader`/`json`/`send`/`end`.
 */
export function routeAsPagesHandler(route: RouteModule) {
  return async (req: NextApiRequest, res: NextApiResponse): Promise<void> => {
    const method = (req.method ?? "GET").toUpperCase() as Method;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers ?? {})) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
    if (!headers.has("user-agent")) headers.set("user-agent", "Mozilla/5.0 (route test)");
    let body: BodyInit | undefined;
    if (method !== "GET" && method !== "HEAD" && req.body !== undefined && req.body !== "") {
      if (typeof req.body === "string" || Buffer.isBuffer(req.body)) body = req.body as BodyInit;
      else {
        body = JSON.stringify(req.body);
        if (!headers.has("content-type")) headers.set("content-type", "application/json");
      }
    }
    const path = (req.url && req.url.startsWith("/") ? req.url : "/api/route-test").split("?")[0];
    const query = (req.query ?? {}) as Record<string, string | string[]>;
    const response = await callRouteRaw(route, method, new Request(`http://${headers.get("host") ?? "localhost"}${path}`, { method, headers, body }), query);
    writeBack(response.status, response.headers, Buffer.from(await response.arrayBuffer()), res);
  };
}

async function callRouteRaw(route: RouteModule, method: Method, request: Request, params: Record<string, string | string[]>) {
  const fn = route[method];
  if (!fn) throw new Error(`route has no ${method} export`);
  return fn(request, { params: Promise.resolve(params) });
}

function writeBack(status: number, headers: Headers, bytes: Buffer, res: NextApiResponse) {
  const r = res as any;
  if (typeof r.setHeader === "function") {
    headers.forEach((v, k) => {
      if (k !== "set-cookie" && k !== "content-length" && k !== "etag") r.setHeader(k, v);
    });
    const cookies = headers.getSetCookie();
    if (cookies.length) r.setHeader("Set-Cookie", cookies.length === 1 ? cookies[0] : cookies);
  }
  const target = typeof r.status === "function" ? r.status(status) ?? r : r;
  if (typeof r.status !== "function") r.statusCode = status;
  const type = headers.get("content-type") ?? "";
  if (!bytes.length) return (target.end ?? r.end).call(target);
  if (type.includes("json") && typeof (target.json ?? r.json) === "function") return (target.json ?? r.json).call(target, JSON.parse(bytes.toString("utf8")));
  const text = type.startsWith("text/") || type.includes("xml") || !type ? bytes.toString("utf8") : bytes;
  return (target.send ?? r.send ?? target.end ?? r.end).call(target, text);
}
