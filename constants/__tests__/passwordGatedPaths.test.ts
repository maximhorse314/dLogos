import { isPasswordGatedPath } from "../passwordGatedPaths";

describe("isPasswordGatedPath", () => {
  it.each(["/pitch", "/pitch.pdf", "/vision", "/vision.html"])("gates %s", (path) => {
    expect(isPasswordGatedPath(path)).toBe(true);
  });

  // Next matches rewrite sources case-insensitively, so these reach the same
  // files. A case-sensitive gate served /PITCH with no password.
  it.each(["/PITCH", "/Pitch", "/VISION", "/Vision", "/Vision.HTML", "/vision/"])(
    "gates %s (same destination as the lower-case path)",
    (path) => {
      expect(isPasswordGatedPath(path)).toBe(true);
    },
  );

  it.each(["/", "/explore", "/visionary-host-1a2b3c", "/pitchfork", "/podcasts/vision", "/api/v2/podcasts", "/password-login"])(
    "leaves %s alone",
    (path) => {
      expect(isPasswordGatedPath(path)).toBe(false);
    },
  );
});
