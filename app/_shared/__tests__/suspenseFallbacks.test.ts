import fs from "fs";
import path from "path";
import ts from "typescript";
import { NO_SPACE_BOUNDARIES } from "./noSpaceBoundaries";

/**
 * EVERY `<Suspense>` HAS ITS OWN SKELETON (CLAUDE.md rule 7, docs/playbooks/page.md §5).
 *
 * The fallback is what a reader sees until the region streams in, so it has the size and shape
 * of what replaces it. A boundary with no `fallback`, `fallback={null}` or `fallback={undefined}`
 * holds nothing: when its region arrives, everything below it moves. The only such boundaries
 * hold things that take no space (JSON-LD, side effects, the click host, a first-visit modal, an
 * admin island); each is listed in `noSpaceBoundaries.ts` with its reason and carries a one-line
 * comment on the boundary saying so.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

/** The first JSX child's tag name: how a boundary is named in the allow-list. */
function childName(node: ts.JsxElement, src: ts.SourceFile): string {
  for (const child of node.children) {
    if (ts.isJsxElement(child)) return child.openingElement.tagName.getText(src);
    if (ts.isJsxSelfClosingElement(child)) return child.tagName.getText(src);
    if (ts.isJsxExpression(child) && child.expression) return "{expression}";
  }
  return "(empty)";
}

function holdsNothing(node: ts.JsxElement, src: ts.SourceFile): boolean {
  const fallback = node.openingElement.attributes.properties.find(
    (p) => ts.isJsxAttribute(p) && p.name.getText(src) === "fallback",
  ) as ts.JsxAttribute | undefined;
  if (!fallback) return true;
  const init = fallback.initializer;
  if (!init || !ts.isJsxExpression(init)) return false;
  const e = init.expression;
  return !e || e.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(e) && e.text === "undefined");
}

type Boundary = { file: string; child: string; line: number };

function emptyBoundaries(): Boundary[] {
  return tsxFiles(APP).flatMap((file) => {
    const text = fs.readFileSync(file, "utf8");
    if (!text.includes("Suspense")) return [];
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: Boundary[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(src) === "Suspense" && holdsNothing(node, src)) {
        found.push({ file: rel(file), child: childName(node, src), line: src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1 });
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
    return found;
  });
}

const key = (b: { file: string; child: string }) => `${b.file} → <${b.child}>`;

describe("every <Suspense> has a skeleton", () => {
  const found = emptyBoundaries();
  const allowed = NO_SPACE_BOUNDARIES.map(key);

  it("a boundary without a fallback holds something that takes no space (noSpaceBoundaries.ts)", () => {
    const left = [...allowed];
    const unlisted = found.filter((b) => {
      const i = left.indexOf(key(b));
      if (i === -1) return true;
      left.splice(i, 1);
      return false;
    });
    expect(unlisted.map((b) => `${b.file}:${b.line} <${b.child}>`)).toEqual([]);
  });

  it("every allow-list entry is a real boundary (one entry per boundary)", () => {
    const left = found.map(key);
    const stale = allowed.filter((k) => {
      const i = left.indexOf(k);
      if (i === -1) return true;
      left.splice(i, 1);
      return false;
    });
    expect(stale).toEqual([]);
  });

  it("every entry says why it takes no space", () => {
    expect(NO_SPACE_BOUNDARIES.filter((b) => b.reason.trim().length === 0).map(key)).toEqual([]);
  });
});
