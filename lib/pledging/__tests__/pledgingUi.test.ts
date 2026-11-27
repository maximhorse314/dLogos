import {
  PLEDGING_UI_FLAG,
  hostnameFromHostHeader,
  isPledgingUiHost,
  resolvePledgingUi,
} from "@/lib/pledging/pledgingUi";

/**
 * The hostname x flag matrix, in one place.
 *
 * The load-bearing row is `dlogos.xyz` with an UNDEFINED flag: PostHog answers
 * `undefined` until it has the flag (and forever if the flag was never created),
 * and that must read as OFF. A test that only covered true/false would let a
 * refactor turn "we have not heard" into "go ahead".
 */
describe("isPledgingUiHost", () => {
  it.each(["localhost", "127.0.0.1", "testnet.dlogos.xyz", "dlogos.xyz", "www.dlogos.xyz"])("is on outright for %s", (host) => {
    expect(isPledgingUiHost(host)).toBe(true);
  });

  it("is on for a vercel branch preview", () => {
    expect(isPledgingUiHost("dlogos-git-fix-pledging-live-round-dlogos.vercel.app")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isPledgingUiHost("TESTNET.DLOGOS.XYZ")).toBe(true);
  });

  it("is on in production, where the show and saving switches decide instead", () => {
    expect(isPledgingUiHost("dlogos.xyz")).toBe(true);
    expect(isPledgingUiHost("DLOGOS.XYZ")).toBe(true);
  });

  it("does not treat a lookalike of an always-on host as one", () => {
    // A subdomain match must be exact: `nottestnet.dlogos.xyz` is not testnet, and
    // `vercel.app` on its own is the apex rather than a preview.
    expect(isPledgingUiHost("nottestnet.dlogos.xyz")).toBe(false);
    expect(isPledgingUiHost("notdlogos.xyz")).toBe(false);
    expect(isPledgingUiHost("dlogos.xyz.attacker.com")).toBe(false);
    expect(isPledgingUiHost("vercel.app")).toBe(false);
    expect(isPledgingUiHost("evil-vercel.app.attacker.com")).toBe(false);
  });

  it("says no when there is no hostname at all", () => {
    expect(isPledgingUiHost(null)).toBe(false);
    expect(isPledgingUiHost(undefined)).toBe(false);
    expect(isPledgingUiHost("")).toBe(false);
  });
});

describe("resolvePledgingUi", () => {
  const nonProdHosts = [
    "localhost",
    "127.0.0.1",
    "testnet.dlogos.xyz",
    "dlogos-git-branch-dlogos.vercel.app",
    "dlogos.xyz",
    "www.dlogos.xyz",
  ];

  it.each(nonProdHosts)("ignores the flag entirely on %s", (host) => {
    expect(resolvePledgingUi(host, true)).toBe(true);
    expect(resolvePledgingUi(host, false)).toBe(true);
    expect(resolvePledgingUi(host, undefined)).toBe(true);
  });

  it("fails closed for a hostname nobody has listed, unless the flag is explicitly on", () => {
    expect(resolvePledgingUi("staging.example.com", undefined)).toBe(false);
    expect(resolvePledgingUi("staging.example.com", false)).toBe(false);
    expect(resolvePledgingUi("staging.example.com", true)).toBe(true);
  });

  it("fails closed with no hostname and no flag", () => {
    // The hook never reaches here before mount — it short-circuits to false — but the
    // resolver still has to answer honestly if it is called with nothing.
    expect(resolvePledgingUi(null, undefined)).toBe(false);
    expect(resolvePledgingUi(undefined, false)).toBe(false);
  });
});

describe("the flag key", () => {
  it("is the one PostHog was set up with", () => {
    // Renaming this splits the flag: the old key keeps whatever rollout it had and
    // the new one answers undefined, which reads as off. Pinned deliberately.
    expect(PLEDGING_UI_FLAG).toBe("pledging-v1");
  });
});

/**
 * The server's Host header, reduced to what the browser would report.
 *
 * This exists so a server-rendered page can seed the hook and answer on the server
 * instead of returning false until it has mounted. Every case below is one where the
 * raw header and `window.location.hostname` DIFFER — which is the only way the seed
 * can reintroduce the hydration mismatch it was added to remove.
 */
describe("hostnameFromHostHeader", () => {
  it("strips the port, which location.hostname never carries", () => {
    // The live failure: a dev box seeds `localhost:3000`, ALWAYS_ON_HOSTNAMES is keyed
    // on `localhost`, and the server resolves false while the client resolves true.
    expect(hostnameFromHostHeader("localhost:3000")).toBe("localhost");
    expect(isPledgingUiHost(hostnameFromHostHeader("localhost:3000"))).toBe(true);
  });

  it("leaves a portless header alone", () => {
    expect(hostnameFromHostHeader("testnet.dlogos.xyz")).toBe("testnet.dlogos.xyz");
  });

  it("lowercases, because the host matrix is keyed lowercase", () => {
    expect(hostnameFromHostHeader("TESTNET.DLOGOS.XYZ:443")).toBe("testnet.dlogos.xyz");
  });

  it("keeps an IPv6 literal whole", () => {
    // Bracketed, and full of colons — splitting on the first one would return "[".
    expect(hostnameFromHostHeader("[::1]:3000")).toBe("[::1]");
    expect(hostnameFromHostHeader("[::1]")).toBe("[::1]");
  });

  it("answers null for nothing, so the hook falls back to mounting", () => {
    expect(hostnameFromHostHeader(undefined)).toBeNull();
    expect(hostnameFromHostHeader(null)).toBeNull();
    expect(hostnameFromHostHeader("   ")).toBeNull();
  });

  it("keeps production on when the Host header carries a port", () => {
    expect(isPledgingUiHost(hostnameFromHostHeader("dlogos.xyz:443"))).toBe(true);
  });
});
