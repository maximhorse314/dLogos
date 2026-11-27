import { renderToStaticMarkup } from "react-dom/server";
import {
  PledgingUiHostProvider,
  usePledgingUiEnabled,
} from "@/lib/pledging/pledgingUi";

/**
 * DOES A PLEDGING SURFACE REACH THE SERVER'S HTML?
 *
 * `renderToStaticMarkup` rather than `render`, and that is the entire point of the file.
 * Testing-library mounts, which runs effects — and effects are exactly what the old hook
 * depended on, so a DOM test would have passed against the broken version. The bug was
 * only ever visible in the markup the SERVER produced, where no effect has run.
 *
 * What it produced, on the one page that asks people for money:
 *
 *   <section id="pledges" data-section-ref-key="pledges">
 *     <div style="content-visibility:auto;contain-intrinsic-size:auto 320px"></div>
 *   </section>
 *
 * 174 bytes. No total, no backers, no cause, nothing for a crawler to index and nothing
 * for a reader to see until hydration had finished.
 */

// PostHog is not running here. `undefined` is also what it genuinely returns until it has
// answered, so this is the real production shape on a host that is not always-on.
jest.mock("posthog-js/react", () => ({ useFeatureFlagEnabled: () => undefined }));

function PledgeSurface() {
  return usePledgingUiEnabled() ? <p>Back this conversation</p> : null;
}

describe("pledging UI in server-rendered markup", () => {
  it("is absent with no seeded hostname, exactly as before", () => {
    // Every page that does not opt in keeps the old behaviour: nothing on the server,
    // the surface appears a beat after hydration.
    expect(renderToStaticMarkup(<PledgeSurface />)).toBe("");
  });

  it("is absent when the provider was mounted with nothing", () => {
    expect(
      renderToStaticMarkup(
        <PledgingUiHostProvider hostname={null}>
          <PledgeSurface />
        </PledgingUiHostProvider>
      )
    ).toBe("");
  });

  it("is PRESENT on an always-on host, without waiting for an effect", () => {
    expect(
      renderToStaticMarkup(
        <PledgingUiHostProvider hostname="testnet.dlogos.xyz">
          <PledgeSurface />
        </PledgingUiHostProvider>
      )
    ).toContain("Back this conversation");
  });

  it("is PRESENT on production, an always-on host since 2026-10-08", () => {
    expect(
      renderToStaticMarkup(
        <PledgingUiHostProvider hostname="dlogos.xyz">
          <PledgeSurface />
        </PledgingUiHostProvider>
      )
    ).toContain("Back this conversation");
  });

  it("stays absent on an unknown host, where an unanswered flag is not permission", () => {
    // The load-bearing row. A seed makes the hook answer on the server; it must not make
    // it answer YES. The host is not an always-on one, PostHog has said nothing, and
    // "we have not heard" is not "ship it".
    expect(
      renderToStaticMarkup(
        <PledgingUiHostProvider hostname="staging.example.com">
          <PledgeSurface />
        </PledgingUiHostProvider>
      )
    ).toBe("");
  });
});
