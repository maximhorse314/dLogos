/**
 * THE BACKEND IMPORT BOUNDARIES (CLAUDE.md §3 rules 3-4, docs/playbooks/services.md §0), shared by
 * the ESLint rule `dlogos-boundaries/boundaries` (eslint.config.mjs) and the allow-list test
 * (app/_shared/__tests__/boundaryAllowlists.test.ts), so the two never disagree.
 *
 * 1. `servicesNoNext`: nothing under `services/`, nor the framework-free core ops-runner imports with
 *    them (`lib/services/`, `lib/errors/` except its Next boundary `next.ts`), imports the framework,
 *    the UI or request-runtime code: `next`, `react`, `@/app/**`, `@/hooks/**`, `@/components/**`,
 *    client data libraries, `@/utils/utils` (UI helpers), browser analytics, `@vercel/functions`,
 *    the Next auth helpers. A service runs the same in a Server Action, a loader, a route,
 *    ops-runner and the worker; what needs the request or the UI belongs to the caller (`guard`,
 *    `effects`, the component).
 * 2. `supabaseClients`: `@supabase/supabase-js`, and the client factories of
 *    `services/backendAuthService`, only where supabase-js is still allowed (Auth, Storage, the
 *    pledge engine) or not yet replaced by Drizzle.
 *
 * The files allowed today are in `eslint.allowlists.json`. The lists only shrink: the test fails
 * on an entry that no longer breaks its rule, and nothing may be added without a reviewer's reason.
 */

const SUPABASE_JS = "@supabase/supabase-js";
const BACKEND_AUTH = /(^@\/services\/backendAuthService$)|(\/backendAuthService$)/;
const FACTORIES = new Set([
  "createBackendSupabaseClient",
  "createBackendSupabaseClientWithToken",
  "createBackendServiceRoleClient",
  "createBackendServiceRoleReadClient",
  "createBackendServerSupabaseClient",
]);

/** Files that must stay framework-free. */
function frameworkFree(file) {
  return file.startsWith("services/") || file.startsWith("lib/services/") || (file.startsWith("lib/errors/") && file !== "lib/errors/next.ts");
}

/** A module a framework-free file may not import. */
const UI_OR_RUNTIME = new Set([
  "clsx",
  "tailwind-merge",
  "posthog-js",
  "swr",
  "@vercel/functions",
  "@supabase/auth-helpers-nextjs",
  "@/utils/utils",
  "@/utils/analytics",
]);

function forbiddenInService(source) {
  return (
    source === "next" || source.startsWith("next/") || source === "react" || source.startsWith("react/") ||
    source.startsWith("@/app/") || source.startsWith("@/hooks/") || source.startsWith("@/components/") ||
    source.startsWith("@tanstack/") || UI_OR_RUNTIME.has(source)
  );
}

/**
 * Whether an import of `source` naming `names` (null: a namespace, default or dynamic import, which
 * may reach any export) is a Supabase client use.
 */
function isSupabaseClientImport(source, names) {
  if (source === SUPABASE_JS) return true;
  if (!BACKEND_AUTH.test(source)) return false;
  return names === null || names.some((n) => FACTORIES.has(n));
}

/** Files the rules cover (repo-relative, posix). Tests, stories, mocks and scripts are out of scope. */
function inScope(file) {
  if (/(^|\/)__tests__\//.test(file) || /\.(test|spec|stories)\.[jt]sx?$/.test(file)) return false;
  return /^(app|lib|services|utils|hooks|components|db|constants|schemas|types|interfaces)\//.test(file) || file === "proxy.ts";
}

const IMPORT_RE = /(?:^|[\s;])(?:import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*["']([^"']+)["']|(?:^|[\s;(=])import\(\s*["']([^"']+)["']\s*\)|(?:^|[\s;])import\s+["']([^"']+)["']/g;

/** Every import in `text` as `{ source, names }` (names null when not a plain named import). */
function importsOf(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const out = [];
  for (const m of code.matchAll(IMPORT_RE)) {
    const source = m[3] || m[4] || m[5];
    if (m[3]) {
      const clause = m[2] || "";
      const braces = /^\{([\s\S]*)\}$/.exec(clause.trim());
      const names = braces
        ? braces[1].split(",").map((s) => s.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]).filter(Boolean)
        : null;
      out.push({ source, names });
    } else out.push({ source, names: null });
  }
  return out;
}

/*
 * 3. `peopleByHandle` (CLAUDE.md §3 rule 17, docs/features/people-identity/architecture.md): a person
 *    is identified by their profile id and referenced by their slug, never by `x_handle` or
 *    `username`. Flags a query that matches on either column (supabase-js filters and PostgREST
 *    filter strings, Drizzle operators, raw SQL predicates) and a profile insert that writes
 *    `username`. Covers ops-runner/src too (ESLint ignores it; the allow-list test scans it). Files
 *    whose only such lookups take a handle that comes from X (a catalyst claim, an X import, an X
 *    sign-in) are in `peopleByHandleXSourced` with their reason; every other file found today is in
 *    `peopleByHandle` (shrink only).
 */
const PERSON_COL = String.raw`(?:\w+_)?(?:x_handle|username)`;
const PERSON_FIELD = String.raw`(?:xHandle|\w+XHandle|username)`;
const HANDLE_MATCHERS = [
  // supabase-js: .eq("x_handle", h), .ilike("nominee.x_handle", h), .in("username", names)
  new RegExp(String.raw`\.(?:eq|neq|ilike|like|in|filter)\(\s*(["'\x60])(?:[\w!]+\.)?${PERSON_COL}\1`, "g"),
  new RegExp(String.raw`\.(?:eq|neq|ilike|like|in|filter)\(\s*[^,;()]*\?[^,;()]*(["'\x60])${PERSON_COL}\1`, "g"),
  new RegExp(String.raw`\.match\(\s*\{[^}]*\b${PERSON_COL}\b`, "g"),
  // PostgREST filter strings: .or(`x_handle.ilike.${h},username.eq.${u}`)
  new RegExp(String.raw`\b${PERSON_COL}\.(?:eq|neq|ilike|like|in)\.`, "g"),
  // Drizzle: eq(profiles.xHandle, h), inArray(topics.speakerXHandle, hs), eq(sql`lower(${profiles.xHandle})`, h)
  new RegExp(String.raw`\b(?:eq|ne|ilike|like|inArray|notInArray)\(\s*[\w.]+\.${PERSON_FIELD}\b`, "g"),
  new RegExp(String.raw`\b(?:eq|ne|ilike|like|inArray|notInArray)\(\s*sql\x60[^\x60]*?\$\{\s*[\w.]+\.${PERSON_FIELD}\s*\}`, "g"),
  // sql templates: lower(${topics.speakerXHandle}) = lower(${h}); lower(p.x_handle) = ${h}
  new RegExp(String.raw`\$\{\s*[\w.]+\.${PERSON_FIELD}\s*\}\s*\)*\s*(?:=|<>|!=|ilike\b|like\b|in\s*\()`, "gi"),
  new RegExp(String.raw`(?<!(?:const|let|var)\s+)\b(?:\w+\.)?${PERSON_COL}\b[^=;\n\x60]{0,40}?\s(?:=|ilike|ILIKE|in|IN)\s+(?:lower\(\s*|any\(\s*|ANY\(\s*)?(?:\$\{|\$\d|'|:\w)`, "g"),
  // an insert that writes username: .insert({ ..., username }), .values([{ username: u }])
  /\.(?:insert|upsert|values)\(\s*(?:\[\s*)?\{(?:[^}]*?,)?\s*["']?username["']?\s*(?:[,}]|:(?!\s*(?:null|undefined)\b))/g,
];
/** A file that inserts profiles, and a `username:` key there that sets a value (not null, a type or a copy). */
const PROFILE_INSERT = /\binsert\(\s*profiles\s*\)|from\(\s*["']profiles["']\s*\)[\s\S]{0,300}?\.(?:insert|upsert)\(/;
const USERNAME_SET = /(?<![\w.])["']?username["']?\??\s*:\s*(?!null\b|undefined\b|string\b|[\w.?]*\.username\b)(?=[\w"'`(])/g;

/** `text` with comments blanked (same offsets, so an index still maps to its line). */
function blankComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, (m, p) => p + " ".repeat(m.length - p.length));
}

/** Every place in `text` that matches a person on x_handle / username, as `{ index, match }`. */
function handleMatches(text) {
  const code = blankComments(text);
  const out = [];
  for (const re of HANDLE_MATCHERS) for (const m of code.matchAll(re)) out.push({ index: m.index, match: m[0] });
  if (PROFILE_INSERT.test(code)) for (const m of code.matchAll(USERNAME_SET)) out.push({ index: m.index, match: m[0] });
  return out.sort((a, b) => a.index - b.index).filter((m, i, all) => i === 0 || m.index !== all[i - 1].index);
}

/** Files `peopleByHandle` covers: the app's scope plus ops-runner's source (generated schema aside). */
function peopleScope(file) {
  if (/(^|\/)__tests__\//.test(file) || /\.(test|spec|stories)\.[jt]sx?$/.test(file)) return false;
  if (file === "db/schema.ts" || file.includes(".generated.")) return false;
  return inScope(file) || file.startsWith("ops-runner/src/");
}

/** The rules `text` (the file `file`) breaks. */
function violations(file, text) {
  const found = { servicesNoNext: false, supabaseClients: false, peopleByHandle: false };
  if (peopleScope(file)) found.peopleByHandle = handleMatches(text).length > 0;
  if (!inScope(file)) return found;
  for (const { source, names } of importsOf(text)) {
    if (frameworkFree(file) && forbiddenInService(source)) found.servicesNoNext = true;
    if (isSupabaseClientImport(source, names)) found.supabaseClients = true;
  }
  return found;
}

module.exports = { frameworkFree, forbiddenInService, isSupabaseClientImport, inScope, peopleScope, importsOf, handleMatches, violations, FACTORIES };
