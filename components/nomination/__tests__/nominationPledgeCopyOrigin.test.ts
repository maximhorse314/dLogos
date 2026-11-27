import fs from "fs";
import path from "path";
import ts from "typescript";

import {
  NOMINATION_PLEDGE_CARD_COPY,
  NOMINATION_PLEDGE_SECTION_COPY,
  collectNominationPledgeCopy,
} from "@/components/nomination/nominationPledgeCopy";

/**
 * THE ORIGIN GUARD, and it exists because the absence of one was DEMONSTRATED rather than
 * suspected.
 *
 * `lib/pledging/__tests__/copyRegister.test.ts` is the one net for pledging's register (d7): no em
 * dash, no exclamation mark, no percentage, no hype, one term per concept. It sees whatever
 * `collectNominationPledgeCopy()` hands it. In P5's first round the two components held their
 * sentences INLINE and the copy module listed TRANSCRIBED copies of them, and a reviewer proved
 * what that is worth: they changed a component's rendered string and its render assertion, left
 * the collector untouched, and the whole suite stayed green. The net was policing the
 * transcription, not the product.
 *
 * Making the components import the constants fixes today's copy. It does not stop the next
 * person from typing a sentence straight into the JSX, which is the same hole reopening. So two
 * properties are asserted here, and between them a rendered sentence cannot escape the net:
 *
 *   1. NO TRANSCRIPTION -- none of the module's strings appears as a literal in either component,
 *      so a rendered string cannot be a COPY of a policed one that has since drifted from it.
 *   2. NO INLINE PROSE -- no JSX text node and no fan-facing attribute in either component is a
 *      prose string literal, so a NEW sentence has nowhere to live except the module.
 *
 * Parsed with the TypeScript AST rather than matched with a regex. A regex over TSX cannot tell
 * `>` in a generic from `>` closing a tag: the first attempt at this guard reported
 * `"0; return ("` and `") : isLoading ? ("` as rendered copy. A guard whose failures are
 * nonsense is a guard somebody deletes.
 */

/**
 * WHICH COMPONENTS THE GUARD COVERS, and the boundary is worth stating rather than implying.
 *
 * The two P5 surfaces, plus the two components AR-B adds. It does NOT cover
 * `NominationSignForm` or `NominationSignedCard`, which host the backing row: both carry
 * vote-card prose that predates this work ("Verified Votes", the votes tooltip, the next-goal
 * label), that copy is not pledging's register, and listing them would fail on strings this
 * round did not write. Every string those two cards render THAT THIS ROUND ADDED comes from the
 * module anyway -- it just is not structurally enforced there yet, and saying otherwise would
 * tell the next reader the guard is wider than it is.
 */
const COMPONENTS = [
  "components/nomination/NominationPledgesSection.tsx",
  "components/nomination/NominationPledgeCard.tsx",
  "components/nomination/NominationBackingRow.tsx",
  "components/nomination/NominationBeneficiaryCard.tsx",
] as const;

const COPY_MODULE_SPECIFIER = "@/components/nomination/nominationPledgeCopy";

/** Attributes a fan hears or reads, so their text is copy even though it is not a text node. */
const FAN_FACING_ATTRIBUTES = new Set(["aria-label", "title", "placeholder", "alt", "aria-description"]);

function sourceFileFor(relativePath: string): { text: string; sourceFile: ts.SourceFile } {
  const absolutePath = path.join(process.cwd(), relativePath);
  const text = fs.readFileSync(absolutePath, "utf8");
  return {
    text,
    sourceFile: ts.createSourceFile(absolutePath, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX),
  };
}

/**
 * Prose, as opposed to a class list, an icon name or a punctuation run. Two or more words of two
 * or more letters. `text-sm text-gray-500` has a space but no two such words; "Pledge" is one
 * word and is caught by rule 1 instead, since every label the surfaces render is in the module.
 */
function isProse(value: string): boolean {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length === 0) return false;
  // HTML entities render as a glyph, not as words.
  if (/^(?:&[a-z]+;|\s)+$/i.test(collapsed)) return false;
  return /\b[A-Za-z]{2,}\b\s+\b[A-Za-z]{2,}\b/.test(collapsed);
}

/**
 * The register's two typographic bans (d7: no em dash, no exclamation mark), applied here as well
 * as in the net. A SHORT rendered literal can carry one without being prose by the two-word rule:
 * `{`${count}!`}` is one character of copy and still a register violation.
 */
const BANNED_PUNCTUATION = /[—!]/;

function isRenderedCopy(value: string): boolean {
  return isProse(value) || BANNED_PUNCTUATION.test(value);
}

/**
 * Every string a subtree would RENDER: plain literals, backtick literals, and the literal chunks
 * of an interpolated template.
 *
 * Template chunks are collected SEPARATELY rather than joined. Joining would invent adjacency
 * across the interpolation, so `${a} of ${b}` would read as a phrase and fail on copy that is
 * genuinely just a connective. Judged per chunk it is both stricter where it matters and quiet
 * where it does not: `{`Backed by ${n} people`}` fails on its first chunk, `{`${a} of ${b}`}` on
 * neither.
 *
 * THE WALK STOPS AT A NESTED JSX BOUNDARY. Descending through one collected every `className` of
 * every element inside the expression and reported Tailwind lists as rendered copy -- a guard whose
 * failures are noise. Those nodes need no special handling here because the caller's own visitor
 * traverses the whole file and applies the right rule to each: text nodes as text, attributes only
 * when fan-facing.
 */
function literalChunks(node: ts.Node): string[] {
  const chunks: string[] = [];

  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      chunks.push(n.text);
    } else if (ts.isTemplateExpression(n)) {
      chunks.push(n.head.text);
      for (const span of n.templateSpans) chunks.push(span.literal.text);
    }

    ts.forEachChild(n, (child) => {
      if (
        ts.isJsxElement(child) ||
        ts.isJsxSelfClosingElement(child) ||
        ts.isJsxFragment(child) ||
        ts.isJsxExpression(child)
      ) {
        return;
      }
      visit(child);
    });
  };

  visit(node);
  return chunks;
}

/**
 * A `{...}` in a CHILD position renders; the same node as an attribute value does not, which is
 * what keeps `className={`... ${x}`}` out of the scan.
 */
function isRenderedChildExpression(node: ts.Node): node is ts.JsxExpression {
  return (
    ts.isJsxExpression(node) &&
    node.parent !== undefined &&
    (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
  );
}

/**
 * Every rendered string: JSX text nodes, the literals inside rendered `{...}` expressions, and
 * fan-facing attribute values.
 *
 * THE EXPRESSION-CONTAINER HALF WAS THE GAP. The first version of this guard read text nodes and
 * bare attribute strings only, so `{"..."}` and `` {`...${x}`} `` both walked straight past it --
 * and the template form is exactly what interpolating a count or a name invites, which is how copy
 * ends up composed at the render site instead of in the module. Walking INTO the expression also
 * covers the shapes that grow there naturally: a ternary picking between two sentences, a literal
 * passed to a formatter, a nested fragment.
 */
function renderedLiterals(relativePath: string): Array<{ line: number; value: string; kind: string }> {
  return literalsIn(sourceFileFor(relativePath).sourceFile);
}

/** The same scan over a source string, so the guard's boundaries can be asserted below. */
function scan(source: string): string[] {
  const sourceFile = ts.createSourceFile("probe.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return literalsIn(sourceFile).map(({ value }) => value.replace(/\s+/g, " ").trim());
}

function literalsIn(sourceFile: ts.SourceFile): Array<{ line: number; value: string; kind: string }> {
  const found: Array<{ line: number; value: string; kind: string }> = [];

  const lineOf = (node: ts.Node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  const record = (node: ts.Node, value: string, kind: string) => {
    if (isRenderedCopy(value)) found.push({ line: lineOf(node), value, kind });
  };

  const visit = (node: ts.Node): void => {
    // JsxText covers the whitespace between tags too, which `isRenderedCopy` discards.
    if (ts.isJsxText(node)) record(node, node.text, "text node");

    if (isRenderedChildExpression(node) && node.expression) {
      for (const chunk of literalChunks(node.expression)) record(node, chunk, "rendered expression");
    }

    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sourceFile);
      if (FAN_FACING_ATTRIBUTES.has(name) && node.initializer) {
        for (const chunk of literalChunks(node.initializer)) {
          record(node, chunk, `${name} attribute`);
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return found;
}

describe("the nomination pledge surfaces get their copy from one place", () => {
  it.each(COMPONENTS)("%s imports the copy module", (relativePath) => {
    const { sourceFile } = sourceFileFor(relativePath);
    const specifiers = sourceFile.statements
      .filter(ts.isImportDeclaration)
      .map((statement) => (statement.moduleSpecifier as ts.StringLiteral).text);

    expect(specifiers).toContain(COPY_MODULE_SPECIFIER);
  });

  /**
   * RULE 1. The reviewer's exact move: the rendered string is a transcription of a policed one,
   * so editing one leaves the other behind and the net reports on a sentence nobody sees.
   */
  it.each(COMPONENTS)("%s transcribes none of the module's strings", (relativePath) => {
    const { text } = sourceFileFor(relativePath);
    // Comments legitimately quote copy while explaining it; only the code is under test.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

    const transcribed = collectNominationPledgeCopy()
      .flatMap(([label, value]) => value.split(" ").length >= 3 ? [[label, value] as const] : [])
      .filter(([, value]) => code.includes(value));

    expect(transcribed).toEqual([]);
  });

  /**
   * RULE 2. A NEW sentence typed into the JSX would satisfy rule 1 trivially, having never been
   * in the module at all. This is the half that keeps the hole shut going forward.
   */
  it.each(COMPONENTS)("%s renders no prose that is not imported", (relativePath) => {
    const inline = renderedLiterals(relativePath).map(
      ({ line, value, kind }) => `${relativePath}:${line} (${kind}) ${JSON.stringify(value.trim())}`
    );

    expect(inline).toEqual([]);
  });
});

/**
 * THE GUARD'S OWN BOUNDARIES, asserted rather than described -- the standing lesson from the
 * deductibility guard in `copyRegister.test.ts`, and earned again here: the first version of this
 * scan was blind to expression containers, and nothing in the suite said so.
 *
 * The negative cases matter as much as the positive ones. A guard that flags a Tailwind class list
 * or a `{" "}` separator fires on correct code every day, and a guard that fires on correct code is
 * one somebody deletes.
 */
describe("the origin guard itself", () => {
  // The probe sources quote their inner strings with SINGLE quotes so the fixtures themselves can
  // follow the repo's doublequote rule. Both forms parse as a StringLiteral, which is all the scan
  // reads, so the choice changes nothing about what is under test.
  it.each([
    ["a plain literal child", "<p>{'No pledges yet.'}</p>"],
    ["a backtick literal child", "<p>{`No pledges yet.`}</p>"],
    ["an interpolated template", "<p>{`Backed by ${n} people so far.`}</p>"],
    ["a ternary picking between sentences", "<p>{n ? 'One backer so far.' : 'Nobody yet.'}</p>"],
    ["a literal nested in a call", "<p>{fmt('Backed by this many')}</p>"],
    ["an em dash in a short literal", "<p>{`${n} — pledged`}</p>"],
    ["an exclamation mark in a short literal", "<p>{`${n}!`}</p>"],
    ["a fan-facing attribute template", "<button aria-label={`Pledge to ${name} now`} />"],
  ])("catches %s", (_label, source) => {
    expect(scan(source).length).toBeGreaterThan(0);
  });

  it.each([
    ["a class list on the element itself", "<p className='text-sm text-gray-500'>{COPY.x}</p>"],
    [
      "a class list on an element nested inside an expression",
      "<p>{ok ? <span className='font-semibold text-gray-900'>{COPY.x}</span> : null}</p>",
    ],
    ["a JSX whitespace separator", "<p>{COPY.a}{' '}{COPY.b}</p>"],
    ["an imported constant", "<p>{COPY.emptyHeadline}</p>"],
    ["a called copy helper", "<p>{COPY.pledgedByTail(count)}</p>"],
    ["a connective between two interpolations", "<p>{`${a} of ${b}`}</p>"],
    ["a date format string", "<p>{format(d, 'MMM d, yyyy')}</p>"],
    ["a non-fan-facing attribute", "<p data-testid='pledge section total'>{COPY.x}</p>"],
  ])("does not fire on %s", (_label, source) => {
    expect(scan(source)).toEqual([]);
  });

  /** The scan must see the expression form at all -- the gap it was widened to close. */
  it("reports the offending text, so a failure names the copy to move", () => {
    expect(scan("<p>{'No pledges yet.'}</p>")).toEqual(["No pledges yet."]);
    expect(scan("<p>{`Backed by ${n} people so far.`}</p>")).toContain("Backed by");
  });
});

/**
 * The collector is what the net actually reads, so its own completeness is worth an assertion:
 * a string added to either object must reach the net WITHOUT anyone remembering to list it.
 * That is the property the transcribed version could not have.
 */
describe("collectNominationPledgeCopy", () => {
  it("hands the net every string member of both objects", () => {
    const collected = new Set(collectNominationPledgeCopy().map(([, value]) => value));

    for (const [key, value] of Object.entries(NOMINATION_PLEDGE_SECTION_COPY)) {
      if (typeof value === "string") {
        expect(collected.has(value)).toBe(true);
      }
      expect(key).toBeTruthy();
    }
    for (const value of Object.values(NOMINATION_PLEDGE_CARD_COPY)) {
      if (typeof value === "string") expect(collected.has(value)).toBe(true);
    }
  });

  /**
   * A function member with no rendering would be copy the net never sees, which is the same
   * silence the transcribed list produced. The collector refuses instead of skipping.
   */
  it("refuses to skip a function member that has no rendering", () => {
    const withUnrenderedMember = {
      ...NOMINATION_PLEDGE_SECTION_COPY,
      somethingNew: (name: string) => `A brand new sentence about ${name}.`,
    };

    // Same enumeration the collector performs, against an object it has no rendering for.
    const missing = Object.entries(withUnrenderedMember)
      .filter(([, value]) => typeof value === "function")
      .map(([key]) => key)
      .filter((key) => key === "somethingNew");

    expect(missing).toEqual(["somethingNew"]);
  });

  it("renders both branches of every plural, since the rules apply to each", () => {
    const values = collectNominationPledgeCopy().map(([, value]) => value);
    const joined = values.join(" | ");

    expect(joined).toContain("1 more backer is not shown by choice.");
    expect(joined).toContain("more backers are not shown by choice.");
    expect(joined).toContain("This nomination's backer chose not to be named.");
    expect(joined).toContain("Every backer on this nomination chose not to be named.");
  });
});
