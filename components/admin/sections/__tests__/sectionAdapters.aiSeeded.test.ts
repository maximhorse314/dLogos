// Nested single-item podcast sections (similar_podcasts, host_and_socials) render
// their SUB-list rows through the shared RowListEditor. Freshly-generated sub-rows
// must carry `_tempId` so they land in the gold "AI drafted" group — not the purple
// "New (unsaved)" / manual group. (Flat-list sections get this from runAllGenerate's
// top-level stamping; nested ones need it in resultToRows.)
import { getAdapter } from "../sectionAdapters";

test("similar_podcasts: generated similar_pods sub-rows are marked AI-seeded (_tempId)", () => {
  const rows = getAdapter("similar_podcasts").resultToRows({
    similar_pods: [{ slug: "a", name: "A", reason: "r" }, { slug: "b" }],
  });
  const pods = (rows[0] as { similar_pods: Array<{ _tempId?: unknown; slug?: string }> }).similar_pods;
  expect(pods).toHaveLength(2);
  expect(pods.every((p) => typeof p._tempId === "string")).toBe(true);
  // Original fields preserved.
  expect(pods[0].slug).toBe("a");
});

test("host_and_socials: generated social_links sub-rows are marked AI-seeded", () => {
  const rows = getAdapter("host_and_socials").resultToRows({
    hosts: [{ name: "Host" }],
    social_links: [{ name: "X", url: "https://x.com/h" }],
  });
  const item = rows[0] as { social_links: Array<{ _tempId?: unknown }> };
  expect(typeof item.social_links[0]._tempId).toBe("string");
});

test("a sub-row that already has an id (loaded row) is NOT re-marked", () => {
  const rows = getAdapter("similar_podcasts").resultToRows({
    similar_pods: [{ id: "existing-1", slug: "a" }],
  });
  const pods = (rows[0] as { similar_pods: Array<{ _tempId?: unknown; id?: string }> }).similar_pods;
  expect(pods[0]._tempId).toBeUndefined();
  expect(pods[0].id).toBe("existing-1");
});
