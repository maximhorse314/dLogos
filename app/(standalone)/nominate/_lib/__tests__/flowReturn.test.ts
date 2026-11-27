import { pickerHref, writeReturn } from "../flowReturn";
import { nominateFlowHref } from "../state";

describe("pickerHref (the shell's picker link)", () => {
  it.each([null, "/explore", "/podcasts/jre/guests/naval?tab=votes&x=a b", "/", "//evil.example", "https://evil.example", "/\\evil"])(
    "builds the same href as nominateFlowHref for returnTo %p",
    (returnTo) => {
      expect(pickerHref(returnTo)).toBe(nominateFlowHref({ returnTo }));
    },
  );

  it("is the bare picker without a safe return path", () => {
    expect(pickerHref(null)).toBe("/nominate");
    expect(pickerHref("//evil.example")).toBe("/nominate");
  });

  it("encodes back as a query value", () => {
    expect(pickerHref("/explore?q=a&b=1")).toBe("/nominate?back=%2Fexplore%3Fq%3Da%26b%3D1");
  });
});

describe("writeReturn", () => {
  it("writes ret only beside back", () => {
    const q = new URLSearchParams();
    writeReturn(q, null, "history");
    expect(q.toString()).toBe("");
    writeReturn(q, "/x", "reload");
    expect(q.toString()).toBe("back=%2Fx&ret=reload");
  });
});
