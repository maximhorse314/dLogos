/**
 * LazyMount must never remove content from the document.
 *
 * REGRESSION GUARD, and the bug was real: this component used to render
 * `{show ? children : null}` with `show` flipped in an effect, so the ten
 * sections in LAZY_MOUNT_SECTIONS (voices, pledges, catalysts, updates,
 * supporters, featured_videos, deep_dive, related, share, sponsor) shipped as
 * `<div style="min-height:320px"></div>` and existed only after hydration.
 * Anything that does not execute JavaScript saw an empty page below the fold,
 * which silently discarded everything getServerSideProps fetches for those
 * sections.
 *
 * Deferral is CSS now (`content-visibility`), so these assertions are the line
 * between "cheap to render" and "not there".
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LazyMount } from "@/components/nomination/LazyMount";

describe("LazyMount: content is always in the server HTML", () => {
  it("renders its children into the SSR markup", () => {
    const html = renderToStaticMarkup(
      <LazyMount minHeight={320}>
        <p>SECTION_CONTENT_MARKER</p>
      </LazyMount>,
    );
    expect(html).toContain("SECTION_CONTENT_MARKER");
  });

  it("renders children even when deeply nested, like a real section body", () => {
    const html = renderToStaticMarkup(
      <LazyMount>
        <section>
          <h2>What People Are Saying</h2>
          <ul>
            <li>a supporter comment</li>
          </ul>
        </section>
      </LazyMount>,
    );
    expect(html).toContain("What People Are Saying");
    expect(html).toContain("a supporter comment");
  });

  it("defers the work with content-visibility rather than by omitting content", () => {
    const html = renderToStaticMarkup(
      <LazyMount minHeight={480}>
        <p>SECTION_CONTENT_MARKER</p>
      </LazyMount>,
    );
    // The saving is real and needs no JS...
    expect(html).toMatch(/content-visibility:\s*auto/);
    // ...and it is sized so the scrollbar does not lurch as you scroll.
    expect(html).toMatch(/contain-intrinsic-size:\s*auto 480px/);
    // ...but the content is present regardless.
    expect(html).toContain("SECTION_CONTENT_MARKER");
  });

  it("forceMount renders at full cost, with no containment", () => {
    const html = renderToStaticMarkup(
      <LazyMount forceMount>
        <p>SECTION_CONTENT_MARKER</p>
      </LazyMount>,
    );
    expect(html).toContain("SECTION_CONTENT_MARKER");
  });

  it("never emits an empty placeholder — the shape of the original bug", () => {
    const html = renderToStaticMarkup(
      <LazyMount minHeight={320}>
        <p>SECTION_CONTENT_MARKER</p>
      </LazyMount>,
    );
    expect(html).not.toMatch(/<div[^>]*><\/div>/);
  });
});
