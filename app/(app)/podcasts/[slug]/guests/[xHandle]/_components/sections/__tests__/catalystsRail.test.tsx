import React from "react";
import { render } from "@testing-library/react";

jest.mock("../../../_lib/loaders/sectionPages", () => ({ CATALYSTS_PAGE_SIZE: 12, loadCatalysts: jest.fn() }));
jest.mock("@/app/_shared/primitives/AvatarPhoto", () => ({ AvatarPhoto: () => null }));
// CatalystsSection imports its Server Action at module scope; it needs Next's server globals,
// which jsdom lacks. CatalystsBody, under test here, renders the rows it is handed.
jest.mock("../../../_lib/sectionActions", () => ({ loadCatalystsBody: () => null }));

import { CatalystsBody, CATALYSTS_PAGE_SIZE } from "../CatalystsSection";
import type { SwapView } from "../../../_lib/swapView";

const view = {
  ids: { podcastId: "pod", nomineeProfileId: "nom" },
  podcastSlug: "jre",
  resolvedNominee: { id: "nom", slug: "michael-saylor-62a357", x_handle: "@saylor" },
  shareUrl: "https://dlogos.xyz/x",
  pagePath: "/podcasts/jre/guests/michael-saylor-62a357",
  searchParams: {},
} as unknown as SwapView;
const catalyst = (i: number) => ({
  id: `c${i}`, name: `Person ${i}`, image_url: null, descriptor: "Host", comment: "Why.", social_links: [], supported: false, rally_count: 0,
});

it("lays up to 12 catalysts in one rail", () => {
  const { container } = render(CatalystsBody({ view, page: 1, data: { catalysts: Array.from({ length: 8 }, (_, i) => catalyst(i)) as never, total: 8 } })!);
  expect(container.querySelectorAll("[data-catalyst-rail] [data-catalyst-card]")).toHaveLength(8);
  expect(container.textContent).not.toMatch(/Show more/);
});

it("pages by N·12 on every device (one page size, so the saved page is the same for every device)", () => {
  expect(CATALYSTS_PAGE_SIZE).toBe(12);
  const { container } = render(CatalystsBody({ view, page: 2, data: { catalysts: Array.from({ length: 24 }, (_, i) => catalyst(i)) as never, total: 30 } })!);
  expect(container.querySelectorAll("[data-catalyst-card]")).toHaveLength(24);
  expect(container.textContent).toMatch(/Show more/);
});
