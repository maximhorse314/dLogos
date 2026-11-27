/**
 * TURBOPACK RESOLVES CSS-MODULE `composes` ONE LEVEL ONLY (g232).
 *
 * `.a { composes: b }` with `.b { composes: c }` gives an element `a b` and never `c`, so
 * every declaration in `.c` silently vanishes: no error, no warning, and the markup looks
 * right. That is how the home page's featured Vote button lost its padding, radius and
 * layout. Every App Router module must name each level it relies on, which this test
 * checks for local classes and for `from global` ones.
 */
import fs from "fs";
import path from "path";

function moduleFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : moduleFiles(full);
    return entry.name.endsWith(".module.css") ? [full] : [];
  });
}

function chainsIn(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const local = new Map<string, string[]>();
  const global = new Map<string, string[]>();
  for (const rule of Array.from(src.matchAll(/^\.([A-Za-z0-9_-]+)\s*\{([^}]*)\}/gm))) {
    const [, cls, body] = rule;
    for (const c of Array.from(body.matchAll(/composes:\s*([^;]+);/g))) {
      const value = c[1].trim();
      const bucket = value.includes(" from ") ? global : local;
      const items = value.includes(" from ") ? [value] : value.split(/\s+/);
      bucket.set(cls, [...(bucket.get(cls) ?? []), ...items]);
    }
  }
  const problems: string[] = [];
  for (const [cls, parents] of Array.from(local)) {
    for (const parent of parents) {
      const missingLocal = (local.get(parent) ?? []).filter((p) => !parents.includes(p));
      const missingGlobal = (global.get(parent) ?? []).filter((g) => !(global.get(cls) ?? []).includes(g));
      if (missingLocal.length || missingGlobal.length) {
        problems.push(`${path.relative(process.cwd(), file)}: .${cls} composes .${parent}, which composes ${[...missingLocal, ...missingGlobal].join(", ")}`);
      }
    }
  }
  return problems;
}

it("names every composes level in App Router CSS modules", () => {
  const problems = moduleFiles(path.join(process.cwd(), "app")).flatMap(chainsIn);
  expect(problems).toEqual([]);
});
