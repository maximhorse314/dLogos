import { buildMomentPath } from "@/lib/episodes/momentParam";

test("buildMomentPath", () => {
  expect(buildMomentPath("pod", "ep", 754)).toBe("/podcasts/pod/episodes/ep?t=754");
});
