/**
 * The Tailwind `content` set for the App Router tree: every file the tree can
 * actually reach, computed from the import graph rather than guessed at.
 *
 * ## Why this exists
 *
 * `tailwind.config.js` scans ./pages, ./components, ./prototypes and ./app —
 * 2,436 files — and emits ONE utility set from them. Both routers then download
 * it. Measured with the Tailwind CLI, that stylesheet is 453,410 b minified /
 * 61,643 b gzipped, and Lighthouse charges the nomination page 880 ms of
 * render-blocking for the first-party CSS it sits in.
 *
 * The App Router tree can reach 546 of those 2,436 files. Generating from just
 * those gives 173,284 b / 26,854 b gzipped — 62% smaller, ~35 KB off the
 * gzipped render-blocking path.
 *
 * ## Why a script and not a glob
 *
 * `./components/**` as a glob gives back only 19% of that, because the shared
 * design system is most of the weight and the app tree uses a small slice of
 * it. A hand-written list of the slice would be correct exactly once and then
 * rot the first time someone adds an import. Recomputing the closure on every
 * build cannot go stale.
 *
 * ## The safety argument, and its one hole
 *
 * A class string in a file the app tree cannot import can never render in the
 * app tree, so dropping it is safe by construction. The hole is class names
 * that are not literals in a reachable file — built at runtime from fragments,
 * or read from the database. Those were already a hazard under the old glob
 * whenever the only literal lived outside ./pages/./components/./prototypes,
 * but this narrows the margin, so `SAFELIST` below is the escape hatch: add a
 * pattern there rather than widening the closure.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const EXTS = [".tsx", ".ts", ".jsx", ".js"];

/** Class names that no reachable file spells out literally. Keep it empty if you can. */
const SAFELIST = [];

function walkDir(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") walkDir(p, out);
    } else if (EXTS.includes(path.extname(entry.name))) {
      out.push(p);
    }
  }
  return out;
}

function resolveSpecifier(spec, fromFile) {
  let base;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null; // a bare package: node_modules, never scanned for classes

  for (const ext of ["", ...EXTS]) {
    const candidate = base + ext;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  for (const ext of EXTS) {
    const candidate = path.join(base, "index" + ext);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

// `import(…)` is matched too: the page lazy-loads its islands and `sonner`, and
// missing those would understate the closure and drop their classes.
const SPECIFIER = /(?:from|import|require\(|import\()\s*["']([^"']+)["']/g;

function appContent() {
  const reached = new Set();
  const queue = [];

  for (const file of walkDir(path.join(ROOT, "app"), [])) {
    reached.add(file);
    queue.push(file);
  }

  while (queue.length) {
    const file = queue.pop();
    let source;
    try {
      source = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const match of source.matchAll(SPECIFIER)) {
      const resolved = resolveSpecifier(match[1], file);
      if (resolved && !reached.has(resolved)) {
        reached.add(resolved);
        queue.push(resolved);
      }
    }
  }

  return [...reached].map((f) => path.relative(ROOT, f).replace(/\\/g, "/")).sort();
}

module.exports = { appContent, SAFELIST };
