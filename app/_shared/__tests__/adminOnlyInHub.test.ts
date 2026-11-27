import fs from "fs";
import path from "path";
import { ADMIN_OUTSIDE_HUB } from "./adminOutsideHub";

/**
 * ADMIN TOOLS LIVE ONLY IN THE ADMIN HUB (or /admin), NEVER IN A PAGE OR CLIENT COMPONENT
 * (CLAUDE.md §3 rule 12, docs/features/admin-hub/playbook.md).
 *
 * Fails when a file under `app/` that is not part of the hub imports an admin module (the hub's
 * Server Actions and guard, the hub components, the admin libs and hooks, the manager check) or
 * branches on an admin check (`isAdmin`, `isDLogosEmail`, ...), unless `adminOutsideHub.ts` lists
 * it: the playbook's allowed exceptions (an admin seeing a hidden page) and the controls already
 * flagged for porting (docs/features/admin-hub/tech-debt.md, "Admin controls still on pages").
 * An entry whose file no longer trips the check fails too, so the list shrinks as ports land.
 *
 * Route handlers (`app/api/**`) are out of scope: their admin gates are authorization, not UI.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

/** The hub itself: its Server Actions and guard, and the island every hub page mounts. */
const HUB = [/^app\/_shared\/admin\//, /^app\/_shared\/islands\/AdminHub(Host)?\.tsx$/];

/** Modules that carry admin capability. A page may mount the hub island; it may not reach these. */
const ADMIN_MODULES = [
  "app/_shared/admin/",
  "app/_shared/lib/hubViewer",
  "components/admin/",
  "lib/admin/",
  "hooks/useIsAdmin",
  "services/admin",
  "services/podcasts/managers",
];

/** An admin check written in place. */
const ADMIN_CHECK = /\b(isAdmin|isRealAdmin|isDLogosEmail|isStaffEmail|authorizeAdmin|authorizeHub|requireHubAccess|requireAdmin|hubAccessAction|loadHubViewer)\b/;

const IMPORT = /(?:import|export)\s[^'"`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const isTest = (r: string) => /__tests__|\.test\.|\.stories\./.test(r);

function importsOf(file: string, text: string): string[] {
  const out: string[] = [];
  for (const m of Array.from(text.matchAll(IMPORT))) {
    const spec = m[1] || m[2] || m[3];
    if (spec.startsWith("@/")) out.push(spec.slice(2));
    else if (spec.startsWith(".")) out.push(rel(path.resolve(path.dirname(file), spec)));
  }
  return out;
}

/** Why a file trips the check, or null. Comments are skipped: a pointer to the hub is fine. */
function adminUse(file: string): string | null {
  const text = fs.readFileSync(file, "utf8");
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imported = importsOf(file, code).find((s) => ADMIN_MODULES.some((m) => s === m.replace(/\/$/, "") || s.startsWith(m)));
  if (imported) return `imports ${imported}`;
  const check = code.match(ADMIN_CHECK);
  return check ? `checks ${check[1]}` : null;
}

const FILES = walk(APP)
  .map((f) => ({ file: f, r: rel(f) }))
  .filter(({ r }) => !isTest(r) && !r.startsWith("app/api/") && !HUB.some((h) => h.test(r)));

const listed = new Map(ADMIN_OUTSIDE_HUB.map((e) => [e.file, e]));

describe("admin tools live only in the Admin Hub (CLAUDE.md §3 rule 12)", () => {
  it("no page or component outside the hub reaches an admin module or checks for an admin", () => {
    const offenders = FILES.map(({ file, r }) => ({ r, why: adminUse(file) }))
      .filter((o) => o.why && !listed.has(o.r))
      .map((o) => `${o.r}: ${o.why}`);
    expect(offenders).toEqual([]);
  });

  it("every listed file still needs its entry (drop it when the port lands)", () => {
    const stale = ADMIN_OUTSIDE_HUB.filter((e) => {
      const full = path.join(ROOT, e.file);
      return !fs.existsSync(full) || !adminUse(full);
    }).map((e) => e.file);
    expect(stale).toEqual([]);
  });

  it("every entry says why, and a flagged one points to its tech-debt line", () => {
    const debt = fs.readFileSync(path.join(ROOT, "docs/features/admin-hub/tech-debt.md"), "utf8");
    for (const e of ADMIN_OUTSIDE_HUB) {
      expect(e.reason.length).toBeGreaterThan(10);
      if (e.kind === "flagged") expect(debt).toContain(`**${e.debt}**`);
    }
  });
});
