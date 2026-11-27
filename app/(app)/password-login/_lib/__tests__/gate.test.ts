import { resolvePasswordGate, sameSitePath } from "../gate";

describe("resolvePasswordGate", () => {
  it("is the testnet wall with no redirect", () => {
    expect(resolvePasswordGate(undefined)).toMatchObject({
      isLinkGate: false,
      title: "Password Protected | dLogos Testnet",
      heading: "dLogos Testnet",
      copy: "This environment is password protected",
      placeholder: "Enter password",
      redirectTo: "/",
    });
  });

  it("is the pitch gate for /pitch paths, and returns to the requested one", () => {
    expect(resolvePasswordGate("/pitch.pdf")).toMatchObject({
      isPitchGate: true,
      isLinkGate: true,
      title: "dLogos Pitch Deck",
      heading: "dLogos",
      placeholder: "Enter provided password",
      redirectTo: "/pitch.pdf",
    });
  });

  it("is the vision gate for /vision and /vision.html", () => {
    for (const path of ["/vision", "/vision.html"]) {
      expect(resolvePasswordGate(path)).toMatchObject({
        isVisionGate: true,
        title: "dLogos",
        copy: "Enter the password provided to you to view this page.",
        redirectTo: path,
      });
    }
  });

  it("prefers the pitch copy when both match", () => {
    expect(resolvePasswordGate(["/vision", "/pitch"]).title).toBe("dLogos Pitch Deck");
  });

  it("treats a repeated redirect as the gate's own page (Pages' query was not a string)", () => {
    expect(resolvePasswordGate(["/pitch", "/pitch"]).redirectTo).toBe("/pitch");
    expect(resolvePasswordGate(["/vision", "/x"]).redirectTo).toBe("/vision");
  });

  it("keeps other same-site paths as the target", () => {
    expect(resolvePasswordGate("/podcasts/jre?x=1#top").redirectTo).toBe("/podcasts/jre?x=1#top");
  });

  it.each(["https://evil.example/pitch", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)", "pitch"])(
    "never leaves the site for %p",
    (target) => {
      expect(resolvePasswordGate(target).redirectTo).toBe("/");
    },
  );
});

describe("sameSitePath", () => {
  it("normalises a path on this origin", () => {
    expect(sameSitePath("/pitch")).toBe("/pitch");
    expect(sameSitePath("/a/../b?c=d")).toBe("/b?c=d");
  });
  it("rejects anything that resolves off-site", () => {
    expect(sameSitePath("//evil.example/x")).toBeNull();
    expect(sameSitePath("/\\evil.example")).toBeNull();
    expect(sameSitePath("")).toBeNull();
  });
});
