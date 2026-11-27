import { parseShareCardCta } from "@/services/appConfig/shareCardCta";
import { ShareCardCtaConfigSchema } from "@/schemas/shareCardCta";

describe("share card CTA config", () => {
  it("a missing or malformed row is the empty config (cards draw their own design)", () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(parseShareCardCta(null)).toEqual({ defaults: {}, templates: {} });
    expect(parseShareCardCta("not json")).toEqual({ defaults: {}, templates: {} });
    expect(parseShareCardCta({ defaults: { style: "none" } })).toEqual({ defaults: {}, templates: {} });
  });

  it("a stored JSON string parses", () => {
    const raw = JSON.stringify({ defaults: { label: "Vote" }, templates: { "podcast-board": { enabled: false } } });
    expect(parseShareCardCta(raw)).toEqual({ defaults: { label: "Vote" }, templates: { "podcast-board": { enabled: false } } });
  });

  it("validates each field", () => {
    const ok = (v: unknown) => ShareCardCtaConfigSchema.safeParse({ defaults: v }).success;
    expect(ok({ url: "https://dlogos.xyz/jre" })).toBe(true);
    expect(ok({ url: "dlogos.xyz" })).toBe(false);
    expect(ok({ url: "javascript:alert(1)" })).toBe(false);
    expect(ok({ label: "x".repeat(41) })).toBe(false);
    expect(ok({ label: "   " })).toBe(false);
    expect(ok({ style: "none" })).toBe(false);
    expect(ok({ align: "right" })).toBe(false);
    expect(ok({ extra: 1 })).toBe(false);
  });
});
