/**
 * Where a fan came from has to survive the trip to the moment they act.
 *
 * The nomination page links to `/nominate`, and the flow rebuilds its own URL from the
 * fields it knows, so `?ref=` and the `utm_*` tags are gone by the time a vote or a
 * pledge is written. These tests pin the per-tab record that carries them across.
 */
import {
  ATTRIBUTION_STORAGE_KEY,
  readAttribution,
  referrerCodeOf,
  rememberAttribution,
} from "@/lib/attribution";

function land(pathAndQuery: string, referrer = "") {
  window.history.replaceState(null, "", pathAndQuery);
  Object.defineProperty(document, "referrer", { value: referrer, configurable: true });
  rememberAttribution();
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  Object.defineProperty(document, "referrer", { value: "", configurable: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("rememberAttribution / readAttribution", () => {
  it("keeps the ref and campaign tags a fan landed with after they move to /nominate", () => {
    land("/podcasts/jre/guests/saylor?ref=AB12CD&utm_source=newsletter&utm_medium=email&utm_campaign=oct-call");
    land("/nominate?entry=quick&podcast=jre&guest=saylor", "http://localhost/podcasts/jre/guests/saylor");

    expect(readAttribution()).toEqual(
      expect.objectContaining({
        ref: "AB12CD",
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "oct-call",
        landing_path: "/podcasts/jre/guests/saylor",
      })
    );
  });

  it("lets a later tagged link replace the earlier one whole, not merge into it", () => {
    land("/podcasts/jre/guests/saylor?ref=AB12CD&utm_source=newsletter");
    land("/spin?utm_source=x&utm_campaign=launch");

    const attribution = readAttribution();
    expect(attribution).toEqual(
      expect.objectContaining({ utm_source: "x", utm_campaign: "launch", landing_path: "/spin" })
    );
    expect(attribution?.ref).toBeUndefined();
  });

  it("records the outside site a fan arrived from when the link carried no tags", () => {
    land("/podcasts/jre/guests/saylor", "https://t.co/abc123");

    expect(readAttribution()).toEqual(
      expect.objectContaining({ referrer_host: "t.co", landing_path: "/podcasts/jre/guests/saylor" })
    );
  });

  it("does not let a sign-in or payment return overwrite where the fan came from", () => {
    land("/podcasts/jre/guests/saylor?ref=AB12CD");
    land("/nominate?step=comment", "https://accounts.google.com/");

    expect(readAttribution()).toEqual(expect.objectContaining({ ref: "AB12CD" }));
    expect(readAttribution()?.referrer_host).toBeUndefined();
  });

  it("records nothing for a fan who only moved around inside the site", () => {
    land("/explore", "http://localhost/");

    expect(readAttribution()).toBeNull();
  });

  it("bounds every value so a hostile link cannot write an unbounded string", () => {
    land(`/spin?utm_campaign=${"c".repeat(400)}&ref=${"r".repeat(400)}`);

    const attribution = readAttribution();
    expect(attribution?.utm_campaign).toHaveLength(100);
    expect(attribution?.ref).toHaveLength(64);
  });

  it("reads a tagged URL even if the capture island has not run yet", () => {
    window.history.replaceState(null, "", "/podcasts/jre/guests/saylor?ref=AB12CD");

    expect(readAttribution()).toEqual(expect.objectContaining({ ref: "AB12CD" }));
  });

  it("returns null instead of throwing when storage is unavailable", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    window.history.replaceState(null, "", "/nominate");

    expect(() => rememberAttribution()).not.toThrow();
    expect(readAttribution()).toBeNull();
  });

  it("ignores a stored record that is not one of ours", () => {
    window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify({ landing_path: 42 }));
    window.history.replaceState(null, "", "/nominate");

    expect(readAttribution()).toBeNull();
  });
});

describe("referrerCodeOf", () => {
  it("passes an invite code through", () => {
    expect(referrerCodeOf({ ref: "AB12CD" })).toBe("AB12CD");
  });

  // The signatures route caps `referrer_code` at 10 characters and refuses the WHOLE vote
  // when it is longer, so a marketing link like ?ref=newsletter-oct used to cost the vote.
  it("drops a ref the vote API would refuse", () => {
    expect(referrerCodeOf({ ref: "newsletter-october" })).toBeUndefined();
    expect(referrerCodeOf({ ref: "a b" })).toBeUndefined();
  });

  it("returns undefined when there is no record", () => {
    expect(referrerCodeOf(null)).toBeUndefined();
  });
});
