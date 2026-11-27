#!/usr/bin/env node
/**
 * Guards the App Router tree's narrowed Tailwind content set.
 *
 * `tailwind.app.config.js` generates utilities from only the files
 * `scripts/app-tailwind-content.js` can reach by walking imports from `app/`.
 * That is safe as long as the walk is complete: a class string in a file the
 * walk misses would lose its CSS rule, and the failure is SILENT — the element
 * just renders unstyled. This is the check that turns that into a build error.
 *
 * ## What it does
 *
 * Generates the stylesheet twice, with the full config and with the app config,
 * then looks for classes that
 *   (a) have a rule under the full config,
 *   (b) have no rule under the app config, and
 *   (c) appear verbatim in a `class`/`className` attribute somewhere under app/.
 *
 * (a) and (b) alone are the whole point of the change — most of what the
 * narrowing drops is Pages-only utilities. It is (c) that makes a difference
 * meaningful: an app-tree file spells the class out, so the app tree can render
 * it, so dropping its rule is a bug.
 *
 * ## What it cannot catch
 *
 * A class name assembled at runtime from fragments, or read from the database,
 * is not a literal anywhere and so is invisible to both Tailwind's own scanner
 * and this check. That was already true of the old config whenever the literal
 * lived outside its globs. `SAFELIST` in scripts/app-tailwind-content.js is the
 * escape hatch — add a pattern there rather than widening the closure.
 *
 * Usage: node scripts/check-app-css-coverage.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";

const ROOT = process.cwd();
const work = mkdtempSync(join(tmpdir(), "app-css-"));
// Invoke Tailwind's CLI entry with the current node binary rather than through
// `npx`: spawning a `.cmd` shim without a shell is EINVAL on Windows, and
// `shell: true` would put the argv through cmd.exe quoting for no benefit.
const TAILWIND_CLI = join(ROOT, "node_modules", "tailwindcss", "lib", "cli.js");

function build(config, out) {
  execFileSync(
    process.execPath,
    [TAILWIND_CLI, "-c", config, "-i", "styles/global.css", "-o", out, "--minify"],
    { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] },
  );
  return readFileSync(out, "utf8");
}

/** Tailwind escapes selector specials with backslashes; strip them for matching. */
const flatten = (css) => css.split("\\").join("");

/**
 * Does this stylesheet define a rule for this class?
 *
 * A substring test on the de-escaped CSS, not a selector regex. Tailwind's
 * arbitrary values produce selectors a regex reliably mis-parses
 * (`.shadow-[0_1px_2px_rgba(37,22,51,.05)]`, `.[&>p]:mb-3`), and a regex that
 * gets those wrong reports common utilities as missing — which is exactly what
 * the first version of this script did.
 */
const defines = (flatCss, cls) => flatCss.includes("." + cls);

/** Every class name spelled out literally in a class/className attribute under app/. */
function classesWrittenInAppTree() {
  const found = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") walk(p);
        continue;
      }
      if (![".tsx", ".ts", ".jsx", ".js"].includes(extname(entry.name))) continue;
      const src = readFileSync(p, "utf8");
      for (const m of src.matchAll(/className\s*=\s*["'`]([^"'`]+)["'`]/g)) {
        for (const c of m[1].split(/\s+/)) if (c && !c.includes("$")) found.add(c);
      }
    }
  };
  walk(join(ROOT, "app"));
  return found;
}

try {
  const full = build("tailwind.config.js", join(work, "full.css"));
  const app = build("tailwind.app.config.js", join(work, "app.css"));

  const flatFull = flatten(full);
  const flatApp = flatten(app);
  const written = classesWrittenInAppTree();

  const dropped = [...written].filter((c) => defines(flatFull, c) && !defines(flatApp, c));

  const fullSize = statSync(join(work, "full.css")).size;
  const appSize = statSync(join(work, "app.css")).size;
  const pct = Math.round((1 - appSize / fullSize) * 100);
  console.log(`full config: ${fullSize} b · app config: ${appSize} b (-${pct}%)`);
  console.log(`classes written in app/: ${written.size} · rules dropped by narrowing: ${dropped.length}`);

  if (dropped.length) {
    console.error("\n❌ These classes are written in app/ but lost their CSS rule:\n");
    for (const c of dropped.sort()) console.error("   " + c);
    console.error(
      "\nscripts/app-tailwind-content.js is not reaching the file that defines them.\n" +
        "Fix the import walk, or add the class to its SAFELIST — do not widen the glob.",
    );
    process.exit(1);
  }

  console.log("\n✅ Every class the app tree writes still has a rule under the narrowed config.");
} finally {
  rmSync(work, { recursive: true, force: true });
}
