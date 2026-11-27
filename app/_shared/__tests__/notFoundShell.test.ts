import fs from "fs";
import path from "path";

/**
 * NO `not-found.tsx` THAT WRAPS PAGES MOUNTS THE APP SHELL (docs/playbooks/page.md §9, §12).
 *
 * Next serializes a `not-found.tsx` into the RSC payload of every page below it (the root one into
 * every page, and under Turbopack into the first-level route group's boundary too). One that mounts
 * `AppShell` put two extra copies of the shell and the site footer into every payload. The shell
 * 404 lives in `global-not-found.tsx` (a route of its own) and in segments no page carries it into.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

/** The segments whose 404 wears the shell: no page below them shows anything they would carry. */
const SHELL_404_ALLOWED = ["app/(standalone)/d/not-found.tsx", "app/(standalone)/swipe/not-found.tsx"];

function notFoundFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return notFoundFiles(full);
    return /^not-found\.(tsx|ts|jsx|js)$/.test(entry.name) ? [full] : [];
  });
}

const mountsShell = (file: string) => /\b(AppShell|ShellNotFound)\b/.test(fs.readFileSync(file, "utf8"));

describe("not-found boundaries stay light", () => {
  it("only the listed segments mount the shell", () => {
    const offenders = notFoundFiles(APP).filter(mountsShell).map(rel).sort();
    expect(offenders).toEqual([...SHELL_404_ALLOWED].sort());
  });

  // Next takes a 404's head from the deepest `not-found` module: one without the export blanks the
  // title and drops `noindex` (a browser's `notFound()` answers 200, so the tag is all there is).
  it("every not-found boundary carries the site 404 head", () => {
    const carriesHead = (file: string) => /export const metadata\b[^;]*NOT_FOUND_METADATA/.test(fs.readFileSync(file, "utf8"));
    const missing = [...notFoundFiles(APP), path.join(APP, "global-not-found.tsx")].filter((file) => !carriesHead(file)).map(rel);
    expect(missing).toEqual([]);
  });

  it("the site 404 for unmatched URLs is global-not-found.tsx", () => {
    expect(mountsShell(path.join(APP, "global-not-found.tsx"))).toBe(true);
    expect(mountsShell(path.join(APP, "not-found.tsx"))).toBe(false);
  });
});
