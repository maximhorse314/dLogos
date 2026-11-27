// components/admin/hub/__tests__/copy.test.ts
import { HUB_COPY } from "@/components/admin/hub/copy";

function flatten(o: unknown): string[] {
  if (typeof o === "string") return [o];
  if (o && typeof o === "object") return Object.values(o as Record<string, unknown>).flatMap(flatten);
  return [];
}
const ALL = flatten(HUB_COPY);

describe("hub copy follows the house register (docs/german-copy.md)", () => {
  it("has strings", () => expect(ALL.length).toBeGreaterThan(20));
  it("uses no em dashes and no exclamation marks", () => {
    expect(ALL.filter((t) => /—|!/.test(t))).toEqual([]);
  });
  it("says post, never tweet, in admin-facing copy", () => {
    expect(ALL.filter((t) => /\btweets?\b/i.test(t))).toEqual([]);
  });
  it("uses no hype adjectives or filler adverbs", () => {
    const banned = /\b(seamless|amazing|world-class|revolutionary|powerful|incredible|exciting|simply|effortlessly|easily|just)\b/i;
    expect(ALL.filter((t) => banned.test(t))).toEqual([]);
  });
});
