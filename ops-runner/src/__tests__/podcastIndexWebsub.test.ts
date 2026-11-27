// ops-runner/src/__tests__/podcastIndexWebsub.test.ts
import crypto from "crypto";
import { renewWebsubLeases, subscribe, verifyHubSignature, websubCallbackToken, websubSecretFor } from "../podcastIndex/feeds/websub";

describe("websubSecretFor", () => {
  it("is deterministic per podcast and differs between podcasts", () => {
    expect(websubSecretFor("m", "a")).toBe(websubSecretFor("m", "a"));
    expect(websubSecretFor("m", "a")).not.toBe(websubSecretFor("m", "b"));
  });
});

describe("websubCallbackToken", () => {
  it("is per podcast and differs from the content secret (final review I1)", () => {
    expect(websubCallbackToken("m", "a")).toMatch(/^[0-9a-f]{32}$/);
    expect(websubCallbackToken("m", "a")).not.toBe(websubCallbackToken("m", "b"));
    expect(websubCallbackToken("m", "a")).not.toBe(websubSecretFor("m", "a").slice(0, 32));
  });
});

describe("verifyHubSignature", () => {
  const secret = "s3cret";
  const body = Buffer.from("<rss/>");
  const sig = (algo: string) => `${algo}=${crypto.createHmac(algo, secret).update(body).digest("hex")}`;

  it("accepts sha1 and sha256 signatures", () => {
    expect(verifyHubSignature(body, sig("sha1"), secret)).toBe(true);
    expect(verifyHubSignature(body, sig("sha256"), secret)).toBe(true);
  });

  it("rejects a wrong, missing, malformed or wrong-length signature without throwing", () => {
    expect(verifyHubSignature(body, "sha1=00", secret)).toBe(false);
    expect(verifyHubSignature(body, undefined, secret)).toBe(false);
    expect(verifyHubSignature(body, "nonsense", secret)).toBe(false);
    expect(verifyHubSignature(body, "md5=abc", secret)).toBe(false);
  });
});

describe("subscribe", () => {
  it("posts a form-encoded subscription", async () => {
    const f = jest.fn(async () => ({ status: 202 }) as Response);
    const r = await subscribe(f as any, { hub: "https://hub.example/", topic: "https://feed", callback: "https://cb/x", secret: "s", leaseSeconds: 864000 });
    expect(r).toEqual({ ok: true, status: 202 });
    const body = new URLSearchParams((f.mock.calls[0] as any)[1].body);
    expect(body.get("hub.mode")).toBe("subscribe");
    expect(body.get("hub.topic")).toBe("https://feed");
    expect(body.get("hub.callback")).toBe("https://cb/x");
    expect(body.get("hub.secret")).toBe("s");
  });
});

describe("renewWebsubLeases", () => {
  it("subscribes rows whose lease is missing or ends within two days", async () => {
    const f = jest.fn(async () => ({ status: 202 }) as Response);
    const n = await renewWebsubLeases({
      rows: async () => [
        { podcast_id: "a", websub_hub: "https://hub/", websub_topic: "https://feed/a", websub_lease_until: null },
        { podcast_id: "b", websub_hub: "https://hub/", websub_topic: "https://feed/b", websub_lease_until: new Date(Date.now() + 10 * 86_400_000).toISOString() },
      ],
      fetchImpl: f as any,
      publicUrl: "https://ops.example",
      masterSecret: "m",
    });
    expect(n).toBe(1);
    expect(new URLSearchParams((f.mock.calls[0] as any)[1].body).get("hub.callback")).toBe(
      `https://ops.example/webhooks/websub/a/${websubCallbackToken("m", "a")}`,
    );
  });
});
