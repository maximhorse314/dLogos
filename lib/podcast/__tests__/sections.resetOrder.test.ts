import { resetPodcastSectionOrder, type PodcastLayoutSection } from "@/lib/podcast/sections";

test("resetPodcastSectionOrder preserves title/subtitle overrides", () => {
  const sections: PodcastLayoutSection[] = [
    { id: "spotlight" as any, visible: true, order: 0, title: "My Featured", subtitle: "Sub" },
    { id: "latest_episodes" as any, visible: false, order: 1 },
  ];
  const out = resetPodcastSectionOrder(sections);
  const spotlight = out.find((s) => s.id === ("spotlight" as any))!;
  expect(spotlight.title).toBe("My Featured");
  expect(spotlight.subtitle).toBe("Sub");
  // visibility is preserved too:
  expect(out.find((s) => s.id === ("latest_episodes" as any))!.visible).toBe(false);
});
