import { oauth1Header, oauth1Parts, percentEncode, signatureBaseString } from "../services/x/oauth1";

/**
 * THE VECTOR IS X'S OWN PUBLISHED WORKED EXAMPLE, fetched from
 * docs.x.com/resources/fundamentals/authentication/oauth-1-0a/creating-a-signature
 * on 2026-08-18 — not reconstructed from memory. It pins the two halves that
 * actually go wrong: the signature BASE STRING (double-encoded, sorted, query and
 * form params merged in with the oauth_* set) and the base64 HMAC-SHA1 over it.
 *
 * The doc's example now uses api.x.com; the older api.twitter.com host yields
 * hCtSmYh+iHYCEqBWrE7C7hYmtUk= over the same inputs. Which host is signed is part
 * of the signature, so a client that signs one host and calls another gets a 401
 * that reads like a bad key — hence the host is asserted here too.
 */
const CREDS = {
  consumerKey: "xvz1evFS4wEEPTGEFPHBog",
  consumerSecret: "kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw",
  accessToken: "370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb",
  accessSecret: "LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE",
};

const VECTOR = {
  method: "POST",
  url: "https://api.x.com/1.1/statuses/update.json",
  params: {
    include_entities: "true",
    status: "Hello Ladies + Gentlemen, a signed OAuth request!",
  },
  nonce: "kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg",
  timestamp: "1318622958",
};

const EXPECTED_BASE =
  "POST&https%3A%2F%2Fapi.x.com%2F1.1%2Fstatuses%2Fupdate.json&" +
  "include_entities%3Dtrue%26oauth_consumer_key%3Dxvz1evFS4wEEPTGEFPHBog" +
  "%26oauth_nonce%3DkYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg" +
  "%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D1318622958" +
  "%26oauth_token%3D370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb" +
  "%26oauth_version%3D1.0" +
  "%26status%3DHello%2520Ladies%2520%252B%2520Gentlemen%252C%2520a%2520signed%2520OAuth%2520request%2521";

const EXPECTED_SIGNATURE = "Ls93hJiZbQ3akF3HF3x1Bz8/zU4=";

describe("percentEncode", () => {
  it("encodes the five characters encodeURIComponent leaves alone", () => {
    expect(percentEncode("!*'()")).toBe("%21%2A%27%28%29");
  });

  it("leaves the RFC 5849 unreserved set alone, including the dot in tweet.fields", () => {
    expect(percentEncode("tweet.fields")).toBe("tweet.fields");
    expect(percentEncode("aZ0-._~")).toBe("aZ0-._~");
  });

  it("encodes space as %20, never as +", () => {
    expect(percentEncode("a b")).toBe("a%20b");
  });
});

describe("signatureBaseString", () => {
  it("matches X's published example byte for byte", () => {
    const base = signatureBaseString(VECTOR.method, VECTOR.url, {
      ...VECTOR.params,
      oauth_consumer_key: CREDS.consumerKey,
      oauth_nonce: VECTOR.nonce,
      oauth_signature_method: "HMAC-SHA1",
      oauth_timestamp: VECTOR.timestamp,
      oauth_token: CREDS.accessToken,
      oauth_version: "1.0",
    });
    expect(base).toBe(EXPECTED_BASE);
  });
});

describe("oauth1Parts", () => {
  it("produces X's published signature for the published inputs", () => {
    const parts = oauth1Parts(CREDS, VECTOR);
    expect(parts.baseString).toBe(EXPECTED_BASE);
    expect(parts.signature).toBe(EXPECTED_SIGNATURE);
  });

  it("signs the query and body params, not just the oauth_* set", () => {
    // Dropping `status` from what is signed is the classic bug: the request is
    // well-formed, X recomputes over the real params, and every call 401s.
    const withoutBody = oauth1Parts(CREDS, { ...VECTOR, params: { include_entities: "true" } });
    expect(withoutBody.signature).not.toBe(EXPECTED_SIGNATURE);
  });
});

describe("oauth1Header", () => {
  it("carries only the oauth_* fields, sorted, quoted and percent-encoded", () => {
    const header = oauth1Header(CREDS, VECTOR);
    expect(header.startsWith("OAuth ")).toBe(true);
    const fields = header.slice("OAuth ".length).split(", ");
    expect(fields.map((f) => f.split("=")[0])).toEqual([
      "oauth_consumer_key",
      "oauth_nonce",
      "oauth_signature",
      "oauth_signature_method",
      "oauth_timestamp",
      "oauth_token",
      "oauth_version",
    ]);
    // The signed params must NOT leak into the header.
    expect(header).not.toContain("status=");
    expect(header).not.toContain("include_entities");
    // The signature is percent-encoded inside the quotes: this one carries a "/".
    expect(header).toContain(`oauth_signature="${percentEncode(EXPECTED_SIGNATURE)}"`);
    expect(header).toContain("%2F");
  });

  it("mints a fresh nonce and timestamp when the caller supplies none", () => {
    const a = oauth1Header(CREDS, { method: "POST", url: "https://api.twitter.com/2/tweets" });
    const b = oauth1Header(CREDS, { method: "POST", url: "https://api.twitter.com/2/tweets" });
    expect(a).not.toBe(b);
  });
});
