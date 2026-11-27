import { builtinModules } from "module";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { dirname, join, relative, resolve, sep } from "path";
import ts from "typescript";

/**
 * ops-runner runs the app's code (`@/services/**`, `@/db/**`, ...) with ONLY its own dependencies:
 * on the droplet the repo root's node_modules is a link to ops-runner/node_modules, and the Next app
 * is never installed there (deploy.md). So every package a module ops-runner loads imports at the
 * top level must be declared in ops-runner/package.json `dependencies`. This walks the static import
 * graph from ops-runner/src, as the runtime loads it (type-only imports are erased), and fails on a
 * package ops-runner does not declare: a service that starts importing a new package fails here, not
 * at boot on the droplet. A lazy `import()` / `require()` inside a function is not followed: it loads
 * only if that path runs (the dLogos services keep Next- and Vercel-only helpers behind one).
 *
 * It also holds ops-runner to its side of the boundary: its own files import only the app's
 * services, database, error and callService helpers, contract files (constants, schemas) and types.
 */

const OPS = resolve(__dirname, "../..");
const ROOT = resolve(OPS, "..");
const SRC = join(OPS, "src");
const declared = new Set(Object.keys((JSON.parse(readFileSync(join(OPS, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies));
const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

/** What ops-runner's own files may import from the app. */
const ALLOWED_APP_PREFIXES = ["@/services/", "@/db/", "@/lib/errors", "@/lib/services/", "@/constants/", "@/schemas/", "@/types/", "@/interfaces/"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__" && name !== "node_modules") walk(p, out);
    } else if (/\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) out.push(p);
  }
  return out;
}

function resolveFile(base: string): string | null {
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** The value (runtime) imports of a file: `import`/`export ... from` that are not type-only. */
function valueImports(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const specs: string[] = [];
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (clause?.isTypeOnly) continue;
      const named = clause?.namedBindings;
      const onlyTypes = clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly);
      if (!onlyTypes) specs.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !node.isTypeOnly) {
      const named = node.exportClause;
      const onlyTypes = named && ts.isNamedExports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly);
      if (!onlyTypes) specs.push(node.moduleSpecifier.text);
    }
  }
  return specs;
}

const packageOf = (spec: string) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
const rel = (p: string) => relative(ROOT, p).split(sep).join("/");

function closure() {
  const packages = new Map<string, string>(); // package -> first file that imports it
  const appImports: { from: string; spec: string }[] = [];
  const seen = new Set<string>();
  const queue = walk(SRC);
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of valueImports(file)) {
      if (spec.startsWith(".") || spec.startsWith("@/")) {
        if (file.startsWith(SRC) && spec.startsWith("@/")) appImports.push({ from: rel(file), spec });
        const target = resolveFile(spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : resolve(dirname(file), spec));
        if (!target) throw new Error(`unresolved import ${spec} in ${rel(file)}`);
        queue.push(target);
      } else if (!builtins.has(spec) && !builtins.has(packageOf(spec))) {
        if (!packages.has(packageOf(spec))) packages.set(packageOf(spec), rel(file));
      }
    }
  }
  return { packages, appImports, files: seen.size };
}

const graph = closure();

it("every package the runtime loads is declared in ops-runner/package.json dependencies", () => {
  const missing = [...graph.packages].filter(([pkg]) => !declared.has(pkg)).map(([pkg, from]) => `${pkg} (first imported by ${from})`);
  expect(missing).toEqual([]);
  // The walk really reached the app's code.
  expect(graph.files).toBeGreaterThan(300);
});

it("ops-runner's own files import only the app's services, db, error helpers, callService and contract files", () => {
  const outside = graph.appImports.filter(({ spec }) => !ALLOWED_APP_PREFIXES.some((p) => spec === p.replace(/\/$/, "") || spec.startsWith(p)));
  expect(outside).toEqual([]);
});
