/**
 * Shape test for the speakers page's SSR contract.
 *
 * The page module has a heavy transitive import graph that can't be loaded
 * inside Jest's CJS sandbox without extensive mocking, so this asserts the
 * structural invariants at the source level (the AEO task 3.2 guard, updated
 * for the delphi-register rebuild): the file exports getServerSideProps (not
 * getStaticProps), it calls the browse loader, it sets a Cache-Control header
 * with s-maxage, and it emits the JSON-LD graphs. If any of these regress,
 * /speakers falls back to client-only rendering — see docs/aeo-audit.md.
 */
import * as fs from "fs";
import * as path from "path";

const pagePath = path.resolve(process.cwd(), "pages/pages/speakers/index.tsx");
const source = fs.readFileSync(pagePath, "utf8");

// Strip block and line comments before asserting "code does not contain X".
const codeOnly = source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

describe("speakers page SSR (task 3.2, delphi register)", () => {
  test("exports getServerSideProps, not getStaticProps", () => {
    expect(codeOnly).toMatch(/export\s+const\s+getServerSideProps\s*:/);
    expect(codeOnly).not.toMatch(/export\s+const\s+getStaticProps\s*:/);
  });

  test("loads real data through the browse loader", () => {
    expect(codeOnly).toMatch(/loadSpeakersBrowseData\s*\(/);
    expect(codeOnly).toMatch(/from\s+["']@\/lib\/load-speakers-delphi["']/);
  });

  test("sets Cache-Control with s-maxage=300", () => {
    expect(codeOnly).toMatch(
      /setHeader\(\s*["']Cache-Control["']\s*,\s*["'][^"']*s-maxage=300[^"']*["']\s*\)/,
    );
  });

  test("emits CollectionPage + Breadcrumb JSON-LD", () => {
    expect(codeOnly).toMatch(/buildSpeakerListJsonLd/);
    expect(codeOnly).toMatch(/buildBreadcrumbJsonLd/);
    expect(codeOnly).toMatch(/<JsonLdScript\b/);
  });

  test("carries crawler-visible SSR copy (sr-only) without a second h1", () => {
    expect(codeOnly).toMatch(/sr-only/);
    expect(codeOnly).not.toMatch(/<h1\b/);
  });
});
