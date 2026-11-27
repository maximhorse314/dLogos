// Claude Code Stop hook: runs ops-runner's checks (jest, PGlite tests, typecheck) when the branch
// changes a file ops-runner loads. ops-runner CI runs only on PRs into `main` (CI.md), so this is
// the check for work headed to `develop`.
//
// "A file ops-runner loads" = ops-runner/**, every repo file reached by following imports from
// ops-runner/src (computed on each run, so there is no list to maintain), and supabase/migrations/**
// (a PGlite test reads one). "Changed" = the working tree against the merge-base with origin/develop
// (committed, staged, unstaged and untracked). A run is keyed on a hash of those files: the same
// content is never checked twice, so a failure is reported once and a fix re-runs the check.
// Exit 2 hands the failure to Claude; exit 0 lets the turn end.

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";

const input = (() => {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
})();
const git = (...args) => execFileSync("git", args, { cwd: input.cwd || process.cwd(), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

let ROOT;
try {
  ROOT = resolve(git("rev-parse", "--show-toplevel"));
} catch {
  process.exit(0);
}
const OPS = join(ROOT, "ops-runner");
if (!existsSync(join(OPS, "package.json"))) process.exit(0);

const base = ["origin/develop", "origin/main"].map((ref) => {
  try {
    return git("merge-base", "HEAD", ref);
  } catch {
    return null;
  }
}).find(Boolean) ?? "HEAD";
const changed = [...new Set([...git("diff", "--name-only", base).split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")])].filter(Boolean);
if (!changed.some((f) => /\.(tsx?|json|sql|cjs|js)$/.test(f))) process.exit(0);

const OPS_NODE_MODULES = join(OPS, "node_modules");
const stopWith = (message) => {
  // A second stop in a row with the same problem lets the turn end instead of looping.
  if (input.stop_hook_active) {
    process.stdout.write(JSON.stringify({ systemMessage: `ops-runner check: ${message}` }));
    process.exit(0);
  }
  process.stderr.write(`ops-runner check: ${message}\n`);
  process.exit(2);
};

let ts;
try {
  ts = createRequire(join(OPS, "package.json"))("typescript");
} catch {
  if (changed.some((f) => f.startsWith("ops-runner/") || f.startsWith("services/") || f.startsWith("db/"))) {
    stopWith("ops-runner's dependencies are not installed. Run `npm ci` in ops-runner/ (and at the repo root), then stop again so the check can run.");
  }
  process.exit(0);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "node_modules") walk(p, out);
    } else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

function resolveFile(b) {
  for (const c of [b, `${b}.ts`, `${b}.tsx`, `${b}.js`, `${b}.json`, join(b, "index.ts"), join(b, "index.tsx")]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** Every module a file names: import/export declarations, import(), require(), jest.mock(), import("x").T. */
function specifiers(file) {
  if (!/\.tsx?$/.test(file)) return [];
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const specs = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node)) {
      const arg = node.arguments[0];
      const callee = node.expression.getText(source);
      const loads = node.expression.kind === ts.SyntaxKind.ImportKeyword || callee === "require" || /^jest\.(mock|doMock|requireActual)$/.test(callee);
      if (loads && arg && ts.isStringLiteralLike(arg)) specs.push(arg.text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      specs.push(node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specs;
}

/** Repo-relative paths of every file outside ops-runner/ that ops-runner/src reaches by import. */
function importedAppFiles() {
  const outside = new Set();
  const seen = new Set();
  const queue = walk(join(OPS, "src"));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of specifiers(file)) {
      const b = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(file), spec) : null;
      const target = b && resolveFile(b);
      if (!target) continue;
      if (!target.startsWith(OPS + sep)) outside.add(relative(ROOT, target).split(sep).join("/"));
      queue.push(target);
    }
  }
  return outside;
}

const appFiles = importedAppFiles();
const relevant = changed
  .filter((f) => f.startsWith("ops-runner/") || f.startsWith("supabase/migrations/") || appFiles.has(f))
  .sort();
if (!relevant.length) process.exit(0);

const hash = createHash("sha256");
for (const f of relevant) {
  const p = join(ROOT, f);
  hash.update(f).update(existsSync(p) ? readFileSync(p) : "<deleted>");
}
const fingerprint = hash.digest("hex");
const stateFile = resolve(ROOT, git("rev-parse", "--git-path", "ops-runner-check"));
if (existsSync(stateFile) && readFileSync(stateFile, "utf8").trim() === fingerprint) process.exit(0);

if (!existsSync(OPS_NODE_MODULES) || !existsSync(join(ROOT, "node_modules"))) {
  stopWith("this branch changes files ops-runner loads, but dependencies are missing. Run `npm ci` at the repo root and in ops-runner/, then stop again so the check can run.");
}

const steps = [
  ["jest", ["test"], "--max-old-space-size=4096"],
  ["PGlite tests", ["run", "test:pglite"], "--max-old-space-size=4096"],
  ["typecheck", ["run", "typecheck"], "--max-old-space-size=6144"],
];
for (const [name, args, heap] of steps) {
  // One command string through the shell: npm is npm.cmd on Windows, and the args are constants.
  const run = spawnSync(`npm ${args.join(" ")}`, { cwd: OPS, encoding: "utf8", shell: true, env: { ...process.env, NODE_OPTIONS: heap } });
  if (run.status !== 0) {
    writeFileSync(stateFile, fingerprint);
    const out = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim().split("\n").slice(-60).join("\n");
    process.stderr.write(`ops-runner check failed at ${name} (cd ops-runner && npm ${args.join(" ")}). Changed files ops-runner loads: ${relevant.join(", ")}\n\n${out}\n`);
    process.exit(2);
  }
}
writeFileSync(stateFile, fingerprint);
process.stdout.write(JSON.stringify({ systemMessage: `ops-runner check passed (jest, PGlite, typecheck) for ${relevant.length} changed file(s).` }));
