// Shared scanner used by coverage.test.ts: every static .rpc("name") literal
// in app code. Multi-line aware (\s* spans newlines - several gSSP call sites
// break the line after ".rpc("). Dynamic rpc names (template interpolation)
// are invisible to this scan by design; none exist in the app today.
import * as fs from "fs";
import * as path from "path";

// App code only. ops-runner and worker are separate deployables with their own
// DBs; supabase/functions are Deno edge functions; scripts are operator tools.
// `app` is the App Router tree (every page) — its
// server loaders call `.rpc()` directly, same as gSSP does under `pages`, so it
// has to be scanned or a new RPC there gets a false "covered" pass.
const APP_DIRS = ["pages", "app", "lib", "services", "utils", "hooks", "components", "contexts"];
const EXCLUDE_RE = /__tests__|\.test\.|\.stories\.|node_modules/;
// Built fresh per file (global regex carries lastIndex state across exec calls).
function rpcRegex(): RegExp {
  return /\.rpc\(\s*["'`]([\w]+)["'`]/g;
}

function walk(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (EXCLUDE_RE.test(full)) continue;
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
}

// Captures the receiver chain before .from( so we can drop non-DB calls:
// - `client.storage.from("avatars")` (storage buckets, not tables)
// - `Array.from(...)` / `Buffer.from(...)` (JS built-ins)
// [\w.]* stops at parens, so `getClient().from(...)` yields an empty receiver
// and is correctly kept.
function fromRegex(): RegExp {
  return /([\w.]*)\.from\(\s*["'`]([\w]+)["'`]/g;
}
const NON_TABLE_RECEIVERS = /(^|\.)storage$|^(Array|Buffer|Object|Set|Map)$/;

function collect(repoRoot: string, makeRe: () => RegExp, group: number): Map<string, string[]> {
  const files: string[] = [];
  for (const dir of APP_DIRS) {
    const full = path.join(repoRoot, dir);
    if (fs.existsSync(full)) walk(full, files);
  }
  const found = new Map<string, string[]>();
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const re = makeRe();
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      // For .from(), m[1] is the receiver, m[2] the table; for .rpc(), m[1] is the name.
      if (makeRe === fromRegex) {
        // Same-line receiver (client.storage.from / Array.from) ...
        if (NON_TABLE_RECEIVERS.test(m[1])) continue;
        // ... or a multi-line `.storage\n  .from(` chain (storage bucket, not a table).
        const before = content.slice(Math.max(0, m.index - 60), m.index);
        if (/\.storage\s*$/.test(before)) continue;
      }
      const name = m[group];
      const rel = path.relative(repoRoot, file).replace(/\\/g, "/");
      const list = found.get(name) ?? [];
      if (!list.includes(rel)) list.push(rel);
      found.set(name, list);
    }
  }
  return found;
}

/** repoRoot -> map of rpc name -> files that call it (for error messages). */
export function scanRpcLiterals(repoRoot: string): Map<string, string[]> {
  return collect(repoRoot, rpcRegex, 1);
}

/** repoRoot -> map of table name -> files with a `.from("table")` (non-storage). */
export function scanFromLiterals(repoRoot: string): Map<string, string[]> {
  return collect(repoRoot, fromRegex, 2);
}
