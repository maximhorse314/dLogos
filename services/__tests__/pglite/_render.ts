// An App Router page's server render under plain Node (`npm run test:pglite`), for counting what
// it reads: the page's real server components run, the way Flight runs them, against the live
// client. Install it BEFORE the page's modules load (`installServerRender()`, then `require` them).
//
// - `next/font/*` loaders answer empty class names.
// - A `"use client"` module is never evaluated: each export is a client reference, and an element of
//   one renders nothing on the server but its props (children, fallbacks, slots), as Flight sends
//   them. CSS and asset imports are stubs; `server-only` is empty.
// - React's `cache()` keeps one entry per request (`renderRequest`), as it does in a render.
// - `"use cache"` is a directive Node ignores, so every cached read runs: an uncached first visit.
//   `cacheLife` / `cacheTag` do nothing; `connection()` resolves; `after()` callbacks are dropped
//   (they run after the response); `cookies()` / `headers()` answer the request's.
// - The walk: a server component is called and awaited, then its output walked; siblings in
//   parallel; a promise child is awaited; host elements, Suspense (fallback included), fragments
//   and client references walk every prop. Next's `notFound()` / `redirect()` end that branch.
// - A `<Suspense>`'s children are walked beside its parent, not inside it (as Fizz streams them as
//   their own segment), so each server component's `doneAt` (`RenderOutcome.timings`) is when its
//   own output is complete up to the boundaries below it: when its region could be revealed.
import Module from "node:module";
import { readFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";

type Loader = { _load: (request: string, parent: unknown, isMain: boolean) => unknown; _resolveFilename: (request: string, parent: unknown, isMain: boolean) => string };

const USE_CLIENT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(?:(['"])use strict\1;?\s*)?(['"])use client\2/;
const ASSET = /\.(png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|mp4|webm|mp3)$/i;
const CLIENT_REF = Symbol.for("test.render.clientReference");

/** A client module's stand-in: every export a client reference. */
function clientModule(file: string) {
  const refs = new Map<string | symbol, unknown>();
  return new Proxy(
    { __esModule: true },
    {
      get(target, name) {
        if (name === "__esModule") return true;
        if (name === "then") return undefined;
        if (!refs.has(name)) {
          const ref = () => null;
          Object.assign(ref, { [CLIENT_REF]: `${file}#${String(name)}` });
          refs.set(name, ref);
        }
        return refs.get(name);
      },
    },
  );
}

type RequestState = { cookie: string; headers: Headers; memo: WeakMap<object, CacheNode> };
type CacheNode = { done?: boolean; value?: unknown; failed?: boolean; error?: unknown; primitives?: Map<unknown, CacheNode>; objects?: WeakMap<object, CacheNode> };

let request: RequestState | null = null;
let installed = false;

/** React's request cache, keyed like React's (primitives by value, objects by identity). */
function requestCache<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  return (...args: A) => {
    if (!request) return fn(...args);
    let node = request.memo.get(fn);
    if (!node) request.memo.set(fn, (node = {}));
    for (const arg of args) {
      const isObject = (typeof arg === "object" && arg !== null) || typeof arg === "function";
      if (isObject) {
        node.objects ??= new WeakMap();
        let next = node.objects.get(arg as object);
        if (!next) node.objects.set(arg as object, (next = {}));
        node = next;
      } else {
        node.primitives ??= new Map();
        let next = node.primitives.get(arg);
        if (!next) node.primitives.set(arg, (next = {}));
        node = next;
      }
    }
    if (node.done) return node.value as R;
    if (node.failed) throw node.error;
    try {
      node.value = fn(...args);
      node.done = true;
      return node.value as R;
    } catch (error) {
      node.failed = true;
      node.error = error;
      throw error;
    }
  };
}

function cookieStore(header: string) {
  const all = header
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf("=");
      return { name: p.slice(0, i), value: decodeURIComponent(p.slice(i + 1)) };
    });
  return {
    get: (name: string) => all.find((c) => c.name === name),
    getAll: (name?: string) => (name ? all.filter((c) => c.name === name) : all),
    has: (name: string) => all.some((c) => c.name === name),
    toString: () => header,
    size: all.length,
  };
}

/** Installs the module hooks and the Next / React stand-ins. Call once, before requiring the page. */
export function installServerRender(): void {
  if (installed) return;
  installed = true;
  // Next's image loader checks a remote host against the build's `images` config, absent here, except under test.
  (process.env as Record<string, string>).NODE_ENV ??= "test";
  const loader = Module as unknown as Loader;
  const load = loader._load;
  const clients = new Map<string, unknown>();
  loader._load = function (this: unknown, req: string, parent: unknown, isMain: boolean) {
    if (req === "server-only") return {};
    // Next's font loaders run at build; a layout calls them at module scope.
    if (req === "next/font/local" || req === "next/font/google") {
      const font = () => ({ className: "", variable: "", style: { fontFamily: "" } });
      return req === "next/font/local" ? { __esModule: true, default: font } : new Proxy({ __esModule: true }, { get: (_, k) => (k === "__esModule" ? true : font) });
    }
    if (/\.css$/.test(req)) return new Proxy({}, { get: (_, k) => (k === "__esModule" ? false : String(k)) });
    if (ASSET.test(req)) return { __esModule: true, default: { src: `/${req.split("/").pop()}`, width: 1, height: 1 } };
    let file: string;
    try {
      file = loader._resolveFilename(req, parent, isMain);
    } catch {
      return load.call(this, req, parent, isMain);
    }
    if (/\.[cm]?[jt]sx?$/.test(file)) {
      if (clients.has(file)) return clients.get(file);
      if (USE_CLIENT.test(readFileSync(file, "utf8").slice(0, 600))) {
        const stub = clientModule(file);
        clients.set(file, stub);
        return stub;
      }
    }
    return load.call(this, req, parent, isMain);
  };

  const react = require("react") as Record<string, unknown>;
  react.cache = requestCache;
  // The hooks a server component may call (React's server build has these): nothing else renders in this process.
  let ids = 0;
  const readContext = (context: { _currentValue: unknown }) => context._currentValue;
  (react.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as { H: unknown }).H = {
    useId: () => `«s${(ids++).toString(36)}»`,
    useMemo: <T>(make: () => T) => make(),
    useCallback: <T>(fn: T) => fn,
    useDebugValue: () => undefined,
    useContext: readContext,
    readContext,
    use: (usable: { _currentValue?: unknown; $$typeof?: symbol }) => {
      if (usable && "_currentValue" in usable) return usable._currentValue;
      throw new Error("use(promise) in a server component: not supported by the test render");
    },
  };
  const cache = require("next/cache") as Record<string, unknown>;
  cache.cacheLife = () => undefined;
  cache.cacheTag = () => undefined;
  const server = require("next/server") as Record<string, unknown>;
  server.connection = () => Promise.resolve();
  server.after = () => undefined;
  const headers = require("next/headers") as Record<string, unknown>;
  headers.cookies = async () => cookieStore(request?.cookie ?? "");
  headers.headers = async () => request?.headers ?? new Headers();
}

const ELEMENT = new Set([Symbol.for("react.transitional.element"), Symbol.for("react.element")]);
const SUSPENSE = Symbol.for("react.suspense");
const FRAMEWORK_SIGNAL = /^(NEXT_HTTP_ERROR_FALLBACK|NEXT_REDIRECT|NEXT_NOT_FOUND)/;
/** A component without "use client" that calls a client-only hook: it renders on the client, as a client reference would. */
const CLIENT_HOOK = /reading 'use[A-Z]\w*'|\.use[A-Z]\w* is not a function/;

type Element = { $$typeof: symbol; type: unknown; props: Record<string, unknown> };

export interface RenderOutcome {
  /** Server components that threw (not Next's `notFound()` / `redirect()`), by name. */
  errors: Array<{ component: string; error: unknown }>;
  /** Branches that ended in `notFound()` / `redirect()`. */
  signals: string[];
  /** Server components run. */
  components: number;
  /**
   * Each server component that rendered, in completion order, with `performance.now()` times: when
   * it was called, when its function returned its output (its own awaits done), and when that
   * output was walked to the end, the `<Suspense>` boundaries below it left out (`doneAt`: when its
   * region is complete, so could stream).
   */
  timings: ComponentTiming[];
}

export interface ComponentTiming {
  component: string;
  /** The render path to it, outermost first, ending with `component`. */
  path: readonly string[];
  startedAt: number;
  returnedAt: number;
  doneAt: number;
}

/** The server components being rendered where the caller runs, outermost first (empty outside a render). */
const rendering = new AsyncLocalStorage<readonly string[]>();
export const renderPath = (): readonly string[] => rendering.getStore() ?? [];

/** Runs `work` as the named root of the render path (`renderPath()` inside it starts with `name`). */
export const asRoot = <T>(name: string, work: () => T): T => rendering.run([name], work);

/** Walks a server tree the way Flight renders it (see the file's head). */
/** The children of the `<Suspense>` boundaries met so far: walked beside their parent, awaited at the request's end. */
const boundariesOf = new WeakMap<RenderOutcome, Promise<void>[]>();

async function walk(node: unknown, path: readonly string[], out: RenderOutcome, seen: WeakSet<object>): Promise<void> {
  if (node === null || node === undefined || typeof node !== "object") return;
  if (seen.has(node)) return;
  seen.add(node);
  if (typeof (node as PromiseLike<unknown>).then === "function") {
    let value: unknown;
    try {
      value = await node;
    } catch (error) {
      return record(error, [...path, "(a promise child)"], out);
    }
    return walk(value, path, out, seen);
  }
  if (Array.isArray(node)) {
    await Promise.all(node.map((child) => walk(child, path, out, seen)));
    return;
  }
  const el = node as Element;
  if (!ELEMENT.has(el.$$typeof)) {
    const proto = Object.getPrototypeOf(node);
    if (proto === Object.prototype || proto === null) await Promise.all(Object.values(node).map((v) => walk(v, path, out, seen)));
    return;
  }
  const { type, props } = el;
  if (typeof type === "function" && !(CLIENT_REF in type) && !(type.prototype && type.prototype.isReactComponent)) {
    const inner = [...path, type.name || "anonymous"];
    const startedAt = performance.now();
    let rendered: unknown;
    try {
      rendered = await rendering.run(inner, () => (type as (p: unknown) => unknown)(props));
    } catch (error) {
      if (!CLIENT_HOOK.test(String((error as Error)?.message))) return record(error, inner, out);
      return walkProps(props, path, out, seen);
    }
    const returnedAt = performance.now();
    out.components++;
    await walk(rendered, inner, out, seen);
    out.timings.push({ component: inner[inner.length - 1], path: inner, startedAt, returnedAt, doneAt: performance.now() });
    return;
  }
  if (type === SUSPENSE) {
    // Its fallback is part of the parent's output; its children stream as their own segment.
    const { children, ...rest } = props ?? {};
    boundariesOf.get(out)?.push(walk(children, path, out, seen));
    return walkProps(rest, path, out, seen);
  }
  // A host element, Suspense, a fragment, a provider or a client reference: every prop is sent.
  return walkProps(props, path, out, seen);
}

async function walkProps(props: Record<string, unknown> | undefined, path: readonly string[], out: RenderOutcome, seen: WeakSet<object>) {
  await Promise.all(Object.values(props ?? {}).map((v) => walk(v, path, out, seen)));
}

function record(error: unknown, path: readonly string[], out: RenderOutcome) {
  const component = path.join(" > ");
  const digest = String((error as { digest?: string })?.digest ?? (error as Error)?.message ?? "");
  if (FRAMEWORK_SIGNAL.test(digest)) out.signals.push(`${component}: ${digest.split(";").slice(0, 2).join(";")}`);
  else out.errors.push({ component, error });
}

/**
 * One request: `render()` returns what the route renders (the layouts and page as one element,
 * `generateMetadata`'s promise, …); each value is walked to the end, in parallel, inside one
 * request cache. Wrap a root in `asRoot(name, …)` to name it in `renderPath()`.
 */
export async function renderRequest(
  { cookie = "", headers = {} }: { cookie?: string; headers?: Record<string, string> },
  render: () => unknown[],
): Promise<RenderOutcome> {
  if (!installed) throw new Error("installServerRender() first");
  if (request) throw new Error("one request at a time");
  request = { cookie, headers: new Headers({ ...headers, cookie }), memo: new WeakMap() };
  const out: RenderOutcome = { errors: [], signals: [], components: 0, timings: [] };
  try {
    const seen = new WeakSet<object>();
    const boundaries: Promise<void>[] = [];
    boundariesOf.set(out, boundaries);
    await Promise.all(render().map((root) => walk(root, renderPath(), out, seen)));
    while (boundaries.length) await Promise.all(boundaries.splice(0));
    return out;
  } finally {
    request = null;
  }
}
