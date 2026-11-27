import React from "react";
import { render, screen } from "@testing-library/react";

const loadCatalysts = jest.fn();
jest.mock("../../../_lib/loaders/sectionPages", () => ({ CATALYSTS_PAGE_SIZE: 12, loadCatalysts: (...a: unknown[]) => loadCatalysts(...a) }));
jest.mock("@/app/_shared/primitives/AvatarPhoto", () => ({
  AvatarPhoto: ({ src }: { src: string }) => <span data-photo={src} />,
}));

import { ChampionedByRow } from "../ChampionedByRow";
import type { NominationPageModel } from "../../../_lib/pageModel";

const model = (visible: boolean) =>
  ({
    visible: (id: string) => (id === "catalysts" ? visible : true),
    nomineeIdentifier: "michael-saylor-62a357",
    routeParams: { slug: "the-joe-rogan-experience-684639a4", xHandle: "michael-saylor-62a357" },
    core: {
      podcast: { id: "pod-1", slug: "the-joe-rogan-experience-684639a4" },
      resolvedNominee: { id: "nom-1", slug: "michael-saylor-62a357" },
    },
  }) as unknown as NominationPageModel;

const catalyst = (i: number, over: Record<string, unknown> = {}) => ({
  id: `c-${i}`,
  name: `Person ${i}`,
  image_url: `https://pbs.twimg.com/profile_images/${i}.jpg`,
  descriptor: "Host",
  comment: "Why it matters.",
  supported: true,
  catalyst_path: `/c/person${i}`,
  ...over,
});

beforeEach(() => loadCatalysts.mockReset());

it("shows only champions, each linking to their catalyst page, and counts the other champions", async () => {
  loadCatalysts.mockResolvedValue({
    catalysts: [1, 2, 3, 4, 5, 6, 7].map((i) => catalyst(i)).concat([catalyst(8, { supported: false })]),
    total: 20,
  });
  render((await ChampionedByRow({ model: model(true) }))!);

  const faces = screen.getAllByRole("link", { name: /championing this nomination/ });
  expect(faces).toHaveLength(5);
  expect(faces[0].getAttribute("href")).toBe("/c/person1");
  expect(screen.getByText("+2").closest("a")!.getAttribute("href")).toBe("#catalysts");
  expect(screen.queryByText("Person 8")).toBeNull();
  expect(screen.getAllByRole("tooltip")).toHaveLength(5);
});

it("names a lone champion", async () => {
  loadCatalysts.mockResolvedValue({ catalysts: [catalyst(1), catalyst(2, { supported: false })], total: 2 });
  render((await ChampionedByRow({ model: model(true) }))!);
  expect(screen.getByRole("link", { name: "Person 1" }).getAttribute("href")).toBe("/c/person1");
});

it("renders nothing when no catalyst is a champion, however many were researched", async () => {
  loadCatalysts.mockResolvedValue({ catalysts: [1, 2, 3].map((i) => catalyst(i, { supported: false })), total: 3 });
  expect(await ChampionedByRow({ model: model(true) })).toBeNull();
});

it("renders nothing when the Key Catalysts section is hidden, without reading", async () => {
  expect(await ChampionedByRow({ model: model(false) })).toBeNull();
  expect(loadCatalysts).not.toHaveBeenCalled();
});

it("renders nothing when no champion has a photo", async () => {
  loadCatalysts.mockResolvedValue({ catalysts: [catalyst(1, { image_url: null })], total: 1 });
  expect(await ChampionedByRow({ model: model(true) })).toBeNull();
});
