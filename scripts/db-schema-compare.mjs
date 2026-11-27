// The schema drift check (.github/workflows/db-schema.yml): compares the committed db/ files
// with the ones `npm run db:schema` just regenerated, ignoring order.
//
// `drizzle-kit pull` reads the catalog without a stable order: tables, relations, constraints
// and foreign keys come back shuffled between runs on the same database. Two files that differ
// only in order describe the same schema, so each file is compared as a sorted list of trimmed
// lines (an import list is sorted inside its braces first). Any added, removed or changed line
// is drift. On a pass the committed files are restored, so an order-only change is never
// reported or committed.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FILES = ["db/schema.ts", "db/relations.ts", "db/demoSchema.generated.ts"];

function lines(path, text) {
  const body = path.endsWith("demoSchema.generated.ts")
    ? JSON.parse(text.slice(text.indexOf("=") + 1).trim().replace(/;$/, ""))
    : text;
  return body
    .split("\n")
    // A reordered list moves its trailing comma to another line; the comma is not content.
    .map((l) => l.trim().replace(/,$/, ""))
    .filter(Boolean)
    .map((l) => l.replace(/^(import \{)([^}]*)(\} from .*)$/, (_a, open, names, close) =>
      `${open} ${names.split(",").map((n) => n.trim()).filter(Boolean).sort().join(", ")} ${close}`))
    .sort();
}

function committed(path) {
  try {
    return execFileSync("git", ["show", `HEAD:${path}`], { encoding: "utf8", maxBuffer: 64 << 20 });
  } catch {
    return "";
  }
}

let drift = false;
for (const path of FILES) {
  const before = committed(path);
  const after = readFileSync(path, "utf8");
  const a = lines(path, before);
  const b = lines(path, after);
  const count = (list) => list.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map());
  const ca = count(a);
  const cb = count(b);
  const removed = [...ca].filter(([l, n]) => (cb.get(l) ?? 0) < n).map(([l]) => l);
  const added = [...cb].filter(([l, n]) => (ca.get(l) ?? 0) < n).map(([l]) => l);
  if (removed.length || added.length) {
    drift = true;
    console.log(`::group::${path}: ${added.length} line(s) added, ${removed.length} removed`);
    for (const l of removed.slice(0, 40)) console.log(`- ${l.slice(0, 300)}`);
    for (const l of added.slice(0, 40)) console.log(`+ ${l.slice(0, 300)}`);
    console.log("::endgroup::");
  } else if (before) {
    writeFileSync(path, before);
  }
}
if (drift) {
  console.log("::notice::db/ was out of date with supabase/migrations: regenerated (CI commits it to the branch).");
  process.exit(1);
}
console.log("db/ matches supabase/migrations (order ignored)");
