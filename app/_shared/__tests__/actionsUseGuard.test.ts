import fs from "fs";
import path from "path";
import { ACTIONS_WITHOUT_GUARD } from "./actionsWithoutGuard";

/**
 * EVERY SERVER ACTION IS ON THE PIPE (CLAUDE.md §3 rule 13, docs/playbooks/actions.md §2). Each
 * function a `"use server"` module exports calls `guard` (limit, auth, schema: the request may
 * enter). An action that runs a service or touches the database (it uses a value imported from
 * `@/services/*` or `@/db/*`, or `getDb`, itself or in a same-file function it calls) also calls
 * `callService`, directly or in a same-file function (a `"use cache"` read, which cannot take the
 * request, runs its service there). An action that only reads the session (whether there is a
 * viewer) or only renders a body whose loaders run their own services through `callService` (a
 * `SwapRegion` body, a viewer part) touches neither, so `guard` is its whole pipe. The actions
 * written before the pipe are in `actionsWithoutGuard.ts`; that list only shrinks (a converted or
 * removed action fails the test until its entry is deleted).
 */

const ROOT = path.resolve(__dirname, "../../..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const isServerActionModule = (source: string) => /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use server["']/.test(source);

/** The body of the function whose header ends at `from`: from its first `{` to the matching `}`. */
function bodyFrom(source: string, from: number): string {
  // Skip the parameter list (it may hold `{ … }` destructuring or object types).
  let i = source.indexOf("(", from);
  for (let depth = 0; i < source.length; i++) {
    if (source[i] === "(") depth++;
    else if (source[i] === ")" && --depth === 0) break;
  }
  // Skip the return type (`Promise<{ … }>`): the body is the first `{` outside angle brackets.
  let open = i + 1;
  for (let angle = 0; open < source.length; open++) {
    if (source.startsWith("=>", open)) open++;
    else if (source[open] === "<") angle++;
    else if (source[open] === ">") angle--;
    else if (source[open] === "{" && angle === 0) break;
  }
  for (let depth = 0, j = open; j < source.length; j++) {
    if (source[j] === "{") depth++;
    else if (source[j] === "}" && --depth === 0) return source.slice(open, j + 1);
  }
  return source.slice(open);
}

const EXPORT_RE = /export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::[^=]+)?=>/g;

const FUNCTION_RE = /(?:async\s+)?function\s+(\w+)\s*\(/g;


/** The same-file functions whose body calls `callService(` (a cached read an action calls). */
function serviceCallers(source: string): string[] {
  return Array.from(source.matchAll(FUNCTION_RE))
    .filter((m) => /\bcallService\(/.test(bodyFrom(source, m.index ?? 0)))
    .map((m) => m[1]);
}

const callsOneOf = (body: string, self: string, fns: string[]) => fns.some((fn) => fn !== self && new RegExp(String.raw`\b${fn}\(`).test(body));

const IMPORT_RE = /import\s+(?!type\b)([^;]*?)\s+from\s+["']@\/(?:services|db)\/[^"']*["']/g;

/** The local names of the values a module imports from a service or the database (type-only imports aside). */
function dataImports(source: string): string[] {
  const names: string[] = [];
  for (const [, clause] of Array.from(source.matchAll(IMPORT_RE))) {
    for (const part of (clause.match(/\{([^}]*)\}/)?.[1] ?? "").split(",")) {
      const item = part.trim();
      if (item && !/^type\s/.test(item)) names.push(item.split(/\s+as\s+/).pop() as string);
    }
    const rest = clause.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
    const star = rest.match(/\*\s+as\s+(\w+)/)?.[1];
    if (star) names.push(star);
    else if (/^\w+$/.test(rest)) names.push(rest);
  }
  return names;
}

/** A body that runs a service or touches the database: `getDb`, or a value from `@/services/*` / `@/db/*`. */
const touchesData = (body: string, names: string[]) => /\bgetDb\(/.test(body) || names.some((n) => new RegExp(String.raw`\b${n}\b`).test(body));

/** Every action one `"use server"` module exports, by name, with whether it is on the pipe. */
function classify(source: string): { name: string; compliant: boolean }[] {
  const callers = serviceCallers(source);
  const names = dataImports(source);
  const dataFns = Array.from(source.matchAll(FUNCTION_RE))
    .filter((m) => touchesData(bodyFrom(source, m.index ?? 0), names))
    .map((m) => m[1]);
  return Array.from(source.matchAll(EXPORT_RE)).map((m) => {
    const name = m[1] ?? m[2];
    const body = bodyFrom(source, m.index ?? 0);
    const runsService = /\bcallService\(/.test(body) || callsOneOf(body, name, callers);
    const needsService = touchesData(body, names) || callsOneOf(body, name, dataFns);
    return { name, compliant: /\bguard\(/.test(body) && (runsService || !needsService) };
  });
}

/** Every exported Server Action in the app as `file#name`, with whether it is on the pipe. */
function serverActions(): { id: string; compliant: boolean }[] {
  return ["app", "lib"].flatMap((dir) =>
    sourceFiles(path.join(ROOT, dir)).flatMap((file) => {
      const source = code(fs.readFileSync(file, "utf8"));
      if (!isServerActionModule(source)) return [];
      return classify(source).map(({ name, compliant }) => ({ id: `${rel(file)}#${name}`, compliant }));
    }),
  );
}

const actions = serverActions();
const allowed = new Set(ACTIONS_WITHOUT_GUARD);

describe("every Server Action is on the pipe", () => {
  it("finds the Server Actions", () => {
    expect(actions.length).toBeGreaterThan(100);
    expect(actions.find((a) => a.id.endsWith("sponsors/_lib/actions.ts#sendSponsorBrief"))).toEqual(expect.objectContaining({ compliant: true }));
    // guard + a same-file cached read that runs callService.
    expect(actions.find((a) => a.id.endsWith("shell/islands/shellActions.ts#loadSearchSpeakers"))).toEqual(expect.objectContaining({ compliant: true }));
    // A render action: guard, then a section body whose loaders run their services.
    expect(actions.find((a) => a.id.endsWith("profiles/[slug]/_lib/sectionActions.tsx#loadBoardBody"))).toEqual(expect.objectContaining({ compliant: true }));
    // A session-only action: guard alone (no service, no database).
    expect(actions.find((a) => a.id.endsWith("lib/viewer/actions.ts#loadSignedInAction"))).toEqual(expect.objectContaining({ compliant: true }));
  });

  it("asks for callService exactly when an action runs a service or touches the database", () => {
    const SERVICE = ["import { listThings, type Thing } from \"@/services/things\";", "import { callService } from \"@/lib/services/callService\";"].join("\n");
    const actionModule = (body: string, imports = SERVICE) => ["\"use server\";", imports, "export async function act(raw: unknown) {", body, "}"].join("\n");
    // A service used without callService fails, even only named; through callService it passes.
    expect(classify(actionModule("await guard(raw, C); return listThings(await getDb(), {});"))).toEqual([{ name: "act", compliant: false }]);
    expect(classify(actionModule("await guard(raw, C); return listThings;"))).toEqual([{ name: "act", compliant: false }]);
    expect(classify(actionModule("await guard(raw, C); return callService(listThings, {});"))).toEqual([{ name: "act", compliant: true }]);
    // The database through a same-file helper fails without callService.
    const viaHelper = ["\"use server\";", "async function read() { return (await getDb()).select(); }", "export async function act(raw: unknown) { await guard(raw, C); return read(); }"].join("\n");
    expect(classify(viaHelper)).toEqual([{ name: "act", compliant: false }]);
    // A session-only action passes with guard alone, never without it.
    expect(classify(actionModule("const { viewer } = await guard({}, C); return viewer !== null;"))).toEqual([{ name: "act", compliant: true }]);
    expect(classify(actionModule("return readSession() !== null;"))).toEqual([{ name: "act", compliant: false }]);
    // A type-only use of a service is no use of one.
    expect(classify(actionModule("await guard(raw, C); return null as Thing | null;", "import type { Thing } from \"@/services/things\";"))).toEqual([{ name: "act", compliant: true }]);
  });

  it("no action outside the allow-list skips the pipe", () => {
    expect(actions.filter((a) => !a.compliant && !allowed.has(a.id)).map((a) => a.id)).toEqual([]);
  });

  it("the allow-list only shrinks: each entry is an existing action that still skips the pipe", () => {
    const byId = new Map(actions.map((a) => [a.id, a]));
    const stale = ACTIONS_WITHOUT_GUARD.filter((id) => !byId.has(id) || byId.get(id)?.compliant);
    expect(stale).toEqual([]);
  });
});
