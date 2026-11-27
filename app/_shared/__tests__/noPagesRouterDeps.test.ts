import fs from "fs";
import path from "path";

/**
 * THE APP ROUTER HAS NO DEPENDENCY ON THE PAGES ROUTER (CLAUDE.md §3 rule 1). `pages/` could be
 * switched off with only `/admin` and its API routes breaking; the procedure that proves it is
 * docs/playbooks/page.md §17. This walks the import graph from every `app/**` module (static,
 * dynamic and `require`, type imports included) through our own modules (`@/` and relative paths).
 *
 * Hard rules, over everything reachable (the Admin Hub's admin code and the moved Pages API
 * handlers included):
 * 1. Nothing resolves into `pages/**`.
 * 2. No runtime import of `next/router` (its `useRouter` throws under the App Router: the nav's Sign
 *    in crashed into `global-error` that way, finalization F15, and jest's global `next/router`
 *    mock hides it from component tests), `next/head`, `next/document` or `next/app`.
 *
 * Soft rules, over what App Router code reaches outside the two exempt zones below:
 * 3. Nothing from `components/**` (except `components/ui/**`) or `prototypes/**`: copy, then
 *    convert into `app/_shared/**` or `lib/`.
 * 4. No Pages-only types: `next/router`, `next/head` (type imports too) and the Pages API and
 *    data-fetching types of `next` (`NextApiRequest`, `GetServerSideProps`, `AppProps`, …), except
 *    the shared server modules in `SHARED_API_MODULES`, which also serve the routes and say why.
 *
 * Exempt zones for 3 and 4 (logged debt, not a pattern):
 * - THE ADMIN HUB. App pages mount the admin's components (`components/admin/**`) lazily. Only
 *   `ADMIN_HUB_HOSTS` may enter them (docs/features/admin-hub/tech-debt.md).
 * - THE /ADMIN MOUNT. /admin runs as is, unported, from `ADMIN_MOUNT` (legacy/to-port/README.md):
 *   only that page may enter `legacy/to-port/admin/**`, and nothing it reaches from there is held
 *   to 3 and 4. The hard rules still hold over it.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");
const EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs"];

/** The only app files allowed to import `components/admin/**` (the Admin Hub). */
const ADMIN_HUB_HOSTS = ["app/_shared/islands/AdminHub.tsx", "app/_shared/islands/AdminHubHost.tsx"];

/** The only app file allowed to import `legacy/to-port/admin/**` (the unported /admin, mounted as is). */
const ADMIN_MOUNT = "app/(app)/admin/page.tsx";

/**
 * Server modules shared by Server Actions and the API routes (moved handlers, the admin's routes):
 * their request helpers take the Pages API types. A type import does not break a Pages switch-off
 * (the types ship with `next`); a new module here needs a reason a reviewer accepts.
 */
const SHARED_API_MODULES: Record<string, string> = {
  "lib/api/serviceResult.ts": "sendServiceResult for the routes; Server Actions use the envelope only",
  "utils/apiHelpers.ts": "the envelope helpers, plus request helpers for routes",
  "utils/apiSecurity.ts": "withApiSecurity for routes; actions share its rate limiter",
  "utils/authServer.ts": "the deep-auth token check, request-typed",
  "lib/api/route/security.ts": "the route handlers' security wrapper over withApiSecurity",
  "lib/api/route/request.ts": "the route handlers' Pages-compatible request",
};

const PAGES_ONLY_NEXT_TYPES =
  /\b(NextApiRequest|NextApiResponse|NextApiHandler|PageConfig|GetServerSideProps\w*|GetStaticProps\w*|GetStaticPaths\w*|InferGetServerSidePropsType|InferGetStaticPropsType|NextPageContext|NextPage|AppProps|AppContext|DocumentContext)\b/;
const PAGES_ONLY_MODULES = /^next\/(router|head|document|app)$/;

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

function resolve(spec: string, from: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const candidate of [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => path.join(base, `index${e}`))]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

interface Import {
  spec: string;
  clause: string;
  typeOnly: boolean;
  target: string | null;
}

const cache = new Map<string, Import[]>();
function importsOf(file: string): Import[] {
  const hit = cache.get(file);
  if (hit) return hit;
  const out: Import[] = [];
  if (/\.(tsx?|jsx?|mjs)$/.test(file)) {
    const src = fs.readFileSync(file, "utf8");
    const re =
      /(?:^|[\s;])(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (let m = re.exec(src); m; m = re.exec(src)) {
      const spec = m[3] ?? m[4] ?? m[5] ?? m[6];
      const clause = m[2] ?? "";
      // `import { type A, type B }` is type-only too.
      const named = clause.match(/^\{([^}]*)\}$/)?.[1];
      const allTyped = !!named && named.split(",").every((n) => !n.trim() || /^type\s/.test(n.trim()));
      const target = resolve(spec, file);
      out.push({ spec, clause, typeOnly: !!m[1] || allTyped, target: target && !target.endsWith(".css") ? target : null });
    }
  }
  cache.set(file, out);
  return out;
}

function appFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") appFiles(full, out);
    } else if (EXTS.includes(path.extname(entry.name)) && !/\.(test|stories)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const ROOTS = appFiles(APP);

/** Every module reachable from `roots`, with the module that first reached it. */
function reach(roots: string[], enter: (from: string, to: string) => boolean): Map<string, string | null> {
  const via = new Map<string, string | null>(roots.map((r) => [r, null]));
  const queue = [...roots];
  while (queue.length) {
    const file = queue.shift() as string;
    for (const { target } of importsOf(file)) {
      if (!target || via.has(target) || !enter(file, target)) continue;
      via.set(target, file);
      queue.push(target);
    }
  }
  return via;
}

const chain = (via: Map<string, string | null>, file: string): string => {
  const steps = [rel(file)];
  for (let at = via.get(file); at; at = via.get(at)) steps.unshift(rel(at));
  return steps.join(" -> ");
};

const everything = reach(ROOTS, () => true);
const isExemptZone = (from: string, to: string) =>
  (ADMIN_HUB_HOSTS.includes(rel(from)) && rel(to).startsWith("components/admin/")) ||
  (rel(from) === ADMIN_MOUNT && rel(to).startsWith("legacy/to-port/admin/"));
const appCode = reach(
  ROOTS,
  (from, to) => !isExemptZone(from, to),
);

describe("the App Router has no dependency on the Pages Router", () => {
  it("reaches nothing under pages/", () => {
    const hits = Array.from(everything.keys()).filter((f) => rel(f).startsWith("pages/")).map((f) => chain(everything, f));
    expect(hits).toEqual([]);
  });

  it("reaches no runtime import of next/router, next/head, next/document or next/app", () => {
    const hits = Array.from(everything.keys()).flatMap((f) =>
      importsOf(f)
        .filter((i) => PAGES_ONLY_MODULES.test(i.spec) && !i.typeOnly)
        .map((i) => `${chain(everything, f)} imports ${i.spec}`),
    );
    expect(hits).toEqual([]);
  });

  it("imports nothing from components/** (except components/ui) or prototypes/**", () => {
    const hits = Array.from(appCode.keys()).flatMap((f) =>
      importsOf(f)
        .filter((i) => i.target && /^(components\/(?!ui\/)|prototypes\/)/.test(rel(i.target)))
        .filter((i) => !(ADMIN_HUB_HOSTS.includes(rel(f)) && rel(i.target as string).startsWith("components/admin/")))
        .map((i) => `${chain(appCode, f)} -> ${rel(i.target as string)}`),
    );
    expect(hits).toEqual([]);
  });

  it("uses no Pages-only types outside the shared API modules", () => {
    const hits = Array.from(appCode.keys())
      .filter((f) => !(rel(f) in SHARED_API_MODULES))
      .flatMap((f) =>
        importsOf(f)
          .filter((i) => PAGES_ONLY_MODULES.test(i.spec) || (i.spec === "next" && PAGES_ONLY_NEXT_TYPES.test(i.clause)))
          .map((i) => `${chain(appCode, f)}: ${i.clause ? `${i.clause} from ` : ""}${i.spec}`),
      );
    expect(hits).toEqual([]);
  });

  it("keeps SHARED_API_MODULES to modules app code reaches that still need it", () => {
    const stale = Object.keys(SHARED_API_MODULES).filter((m) => {
      const file = path.join(ROOT, m);
      return (
        !appCode.has(file) ||
        !importsOf(file).some((i) => i.spec === "next" && PAGES_ONLY_NEXT_TYPES.test(i.clause))
      );
    });
    expect(stale).toEqual([]);
  });
});

/**
 * Tables are read and written only through the Drizzle services (CLAUDE.md, "Drizzle everywhere"):
 * no module the App Router reaches (pages, Server Actions, route handlers, the Admin Hub, browser
 * islands) calls supabase-js's `.from("<table>")`. Storage's `.storage.from("<bucket>")` is fine.
 * The `supabaseClients` list (boundaryAllowlists) tracks who builds a client; this tracks what they read.
 */
describe("the App Router reaches no supabase-js table read or write", () => {
  const TABLE_CALL = /\.from\(\s*["'`]([a-z_]+)["'`]\s*\)/g;
  const tableCalls = (file: string): string[] => {
    const src = fs.readFileSync(file, "utf8");
    const out: string[] = [];
    for (let m = TABLE_CALL.exec(src); m; m = TABLE_CALL.exec(src)) {
      if (!/storage\s*\.?\s*$/.test(src.slice(Math.max(0, m.index - 24), m.index))) out.push(m[1]);
    }
    return out;
  };

  it("finds the scanner's own pattern in a probe (so an empty answer means something)", () => {
    expect("const { data } = await supabase.from(\"profiles\").select(\"id\");".match(TABLE_CALL)).toHaveLength(1);
    expect("await client.storage.from(\"avatars\").upload(name, file);".match(TABLE_CALL)).toHaveLength(1);
  });

  it("no reachable module calls .from(\"<table>\")", () => {
    const offenders = Array.from(everything.keys())
      .filter((f) => /\.(tsx?|jsx?|mjs)$/.test(f) && !rel(f).startsWith("mocks/"))
      .flatMap((f) => tableCalls(f).map((table) => `${table}: ${chain(everything, f)}`));
    expect(offenders).toEqual([]);
  });
});
