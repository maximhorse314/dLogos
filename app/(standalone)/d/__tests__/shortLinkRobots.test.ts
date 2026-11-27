/** @jest-environment node */

/**
 * One robots tag per short-link answer (docs/routes/flow-pages.md):
 * - a hit only redirects, so it is `noindex` (a browser gets it as 200 with the redirect in the
 *   stream, and would otherwise inherit the root layout's `index, follow`);
 * - a miss is the site 404 (`global-not-found.tsx`), whose `noindex` tag Next writes itself, so
 *   our metadata adds none.
 */

jest.mock("next/server", () => ({ connection: jest.fn(async () => undefined) }));

const resolveAlias = jest.fn();
jest.mock("@/lib/urlAliases/resolveAlias", () => ({
  lookupAlias: jest.fn(),
  resolveAlias: (...args: unknown[]) => resolveAlias(...args),
}));

jest.mock("../_lib/eventShortLink", () => ({ redirectToEvent: jest.fn() }));

// The real ones pull in fonts and the app shell; only the metadata matters here.
jest.mock("@/app/_shared/primitives/RootDocument", () => ({
  ROOT_METADATA: { title: "dLogos", robots: { index: true, follow: true } },
  ROOT_VIEWPORT: {},
  RootDocument: () => null,
}));
jest.mock("@/app/(app)/_components/shell/ShellNotFound", () => ({ ShellNotFound: () => null }));

import { generateMetadata } from "../[alias]/page";
import { metadata as beyondTomorrow } from "../beyond-tomorrow/page";
import { metadata as beyondTomorrowDebate } from "../beyond-tomorrow-debate/page";
import { metadata as siteNotFound } from "@/app/global-not-found";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

const NOINDEX = { index: false, follow: false };

function props(alias: string) {
  return { params: Promise.resolve({ alias }), searchParams: Promise.resolve({}) };
}

beforeEach(() => resolveAlias.mockReset());

describe("/d short links: robots", () => {
  it("an alias hit is noindex", async () => {
    resolveAlias.mockResolvedValue("/podcasts/dwarkesh-podcast");
    await expect(generateMetadata(props("dwarkesh"))).resolves.toEqual({ robots: NOINDEX });
  });

  it("an alias miss throws to the 404 instead of answering with its own head", async () => {
    resolveAlias.mockResolvedValue(null);
    await expect(generateMetadata(props("nope-zz"))).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("the event short links are noindex", () => {
    expect(beyondTomorrow.robots).toEqual(NOINDEX);
    expect(beyondTomorrowDebate.robots).toEqual(NOINDEX);
  });

  it("the site 404 leaves the robots tag to Next, keeping the 404 title", () => {
    expect(siteNotFound.robots).toBeNull();
    expect(siteNotFound.title).toBe(NOT_FOUND_METADATA.title);
  });
});
