// __tests__/nextConfigUsernameRewrite.test.ts
//
// next.config.js ends with a catch-all rewrite that sends every unmatched
// top-level path to /profiles/<path>. It is the last rule, so ANY new top-level
// route that is not excluded there is rewritten away and 404s BEFORE its own page
// runs — with no error, no log, and a page file that exists in the build.
//
// That shipped once: /d/<alias> (admin short links) was excluded from the sibling
// HEADERS catch-all and not from this one, so every short link 404d in production
// while the route, the row and the redirect logic were all correct.
//
// The route list lives in constants/profileCatchAll.js, which next.config.js and proxy.ts both read.

import fs from "fs";
import path from "path";
import { PROFILE_CATCH_ALL_PATTERN } from "@/constants/profileCatchAll";

/** The inner pattern of `/:username(<pattern>)`, as a matcher over the path minus its leading slash. */
function usernameMatcher(): RegExp {
  return new RegExp(`^(${PROFILE_CATCH_ALL_PATTERN})$`);
}

describe("next.config.js username catch-all rewrite", () => {
  const matcher = usernameMatcher();

  it("is the rewrite next.config.js serves", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "next.config.js"), "utf8");
    expect(source).toContain("source: `/:username(${PROFILE_CATCH_ALL_PATTERN})`");
  });

  it.each([
    ["d/some-alias", "admin short links"],
    ["vision", "the standalone vision page"],
    ["api/v2/admin/hub/notes", "API routes"],
    ["explore", "a real page"],
    ["podcasts/dwarkesh-podcast-9e1ec162", "a real page tree"],
    ["swipe", "the Swipe page"],
    ["spin", "the Spin page"],
    ["for-hosts", "the For hosts page"],
    ["podcasters", "the old For podcasters address, which redirects to /for-hosts"],
    ["for-guests", "the For guests page"],
    ["sponsors", "the For sponsors page"],
    ["for-beneficiaries", "the For beneficiaries page"],
    ["nominations", "the Nominations index"],
    ["c/mayawrites", "a catalyst page"],
    ["c/maya-chen-1a2b3c", "a catalyst page by slug"],
  ])("does not swallow /%s (%s)", (route) => {
    expect(matcher.test(route)).toBe(false);
  });

  it.each([
    ["daddy-yankee-3522be", "a username that merely STARTS with d"],
    ["michael-levin-d513a2", "an ordinary profile slug"],
    ["swipey-mcswipe-4d5e6f", "a username that merely STARTS with swipe"],
    ["spinoza-fan-1a2b3c", "a username that merely STARTS with spin"],
    ["visionary-host-1a2b3c", "a profile slug that merely STARTS with vision"],
    ["for-hosts-fan-1a2b3c", "a profile slug that merely STARTS with for-hosts"],
    ["for-guests-fan-1a2b3c", "a profile slug that merely STARTS with for-guests"],
    ["sponsorship-fan-1a2b3c", "a profile slug that merely STARTS with sponsors"],
    ["for-beneficiaries-fan-1a2b3c", "a profile slug that merely STARTS with for-beneficiaries"],
    ["nominations-fan-1a2b3c", "a profile slug that merely STARTS with nominations"],
    ["cara-delevingne-1a2b3c", "a profile slug that merely STARTS with c"],
    ["c", "a username that is just c"],
  ])("still rewrites /%s (%s)", (route) => {
    expect(matcher.test(route)).toBe(true);
  });
});
