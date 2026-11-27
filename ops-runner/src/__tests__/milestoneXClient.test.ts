import {
  createXClient,
  isIndeterminateXError,
  PostingDisabledError,
  XIndeterminateError,
  XRequestNotSentError,
  XRequestRejectedError,
} from "../services/x/client";

const CREDS = {
  consumerKey: "ck",
  consumerSecret: "cs",
  accessToken: "at",
  accessSecret: "as",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function client(over: Partial<Parameters<typeof createXClient>[0]> = {}) {
  return createXClient({ credentials: CREDS, postingEnabled: true, ...over });
}

describe("createTweet", () => {
  it("posts the text to /2/tweets with an OAuth 1.0a header and returns the id", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "1900" } }));
    const out = await client({ fetchImpl: fetchImpl as unknown as typeof fetch }).createTweet({
      text: "20 fans want @naval on JRE.",
    });

    expect(out).toEqual({ id: "1900" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.twitter.com/2/tweets");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ text: "20 fans want @naval on JRE." });
    const auth = (init.headers as Record<string, string>).Authorization;
    expect(auth).toMatch(/^OAuth oauth_consumer_key="ck", oauth_nonce="/);
    expect(auth).toContain('oauth_signature_method="HMAC-SHA1"');
  });

  it("attaches media ids in the shape /2/tweets expects", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "2" } }));
    await client({ fetchImpl: fetchImpl as unknown as typeof fetch }).createTweet({
      text: "hi",
      mediaIds: ["m1"],
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ text: "hi", media: { media_ids: ["m1"] } });
  });

  it("refuses to send when X_POSTING_ENABLED is off, and the refusal is NOT indeterminate", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "x" } }));
    const c = createXClient({
      credentials: CREDS,
      postingEnabled: false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(c.createTweet({ text: "hi" })).rejects.toBeInstanceOf(PostingDisabledError);
    expect(fetchImpl).not.toHaveBeenCalled();
    const err = await c.createTweet({ text: "hi" }).catch((e) => e);
    expect(isIndeterminateXError(err)).toBe(false);
  });

  it("refuses to send on a partial credential set", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "x" } }));
    const c = createXClient({
      credentials: { ...CREDS, accessSecret: "" },
      postingEnabled: true,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(c.createTweet({ text: "hi" })).rejects.toBeInstanceOf(XRequestNotSentError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a throw from the pre-send hook means nothing was issued", async () => {
    // This is the seam the state machine's 'failed' vs 'ambiguous' split rests on:
    // the request is fully prepared, then abandoned before send().
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "x" } }));
    const c = client({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      beforeSend: () => {
        throw new Error("simulated pre-send failure");
      },
    });
    const err = await c.createTweet({ text: "hi" }).catch((e) => e);
    expect(err).toBeInstanceOf(XRequestNotSentError);
    expect(isIndeterminateXError(err)).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("hands the pre-send hook the prepared request, so a test can see what would go", async () => {
    const seen: string[] = [];
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "3" } }));
    await client({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      beforeSend: (req) => {
        seen.push(`${req.method} ${req.url}`);
      },
    }).createTweet({ text: "hi" });
    expect(seen).toEqual(["POST https://api.twitter.com/2/tweets"]);
  });

  it("a network failure AFTER the request is issued is indeterminate", async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error("socket hang up");
    });
    const err = await client({ fetchImpl: fetchImpl as unknown as typeof fetch })
      .createTweet({ text: "hi" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(XIndeterminateError);
    expect(isIndeterminateXError(err)).toBe(true);
    expect(fetchImpl).toHaveBeenCalled();
  });

  it("a 5xx is indeterminate: X may have created the post before erroring", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ title: "boom" }, 503));
    const err = await client({ fetchImpl: fetchImpl as unknown as typeof fetch })
      .createTweet({ text: "hi" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(XIndeterminateError);
    expect(isIndeterminateXError(err)).toBe(true);
  });

  it("a 4xx is a definitive rejection: nothing was created, so it is retryable", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ title: "Unauthorized" }, 401));
    const err = await client({ fetchImpl: fetchImpl as unknown as typeof fetch })
      .createTweet({ text: "hi" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(XRequestRejectedError);
    expect(isIndeterminateXError(err)).toBe(false);
    expect((err as Error).message).toContain("401");
  });

  it("a 2xx whose body carries no id is indeterminate, not a silent success", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: {} }));
    const err = await client({ fetchImpl: fetchImpl as unknown as typeof fetch })
      .createTweet({ text: "hi" })
      .catch((e) => e);
    expect(isIndeterminateXError(err)).toBe(true);
  });
});

describe("listRecentTweets", () => {
  it("signs the query parameters, which OAuth 1.0a requires for a GET", async () => {
    let signedBase = "";
    const fetchImpl = jest.fn(async () => jsonResponse({ data: [{ id: "1", text: "a" }] }));
    const out = await client({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      beforeSend: (req) => {
        signedBase = req.signatureBaseString;
      },
    }).listRecentTweets("u1", 100);

    expect(out).toEqual([{ id: "1", text: "a" }]);
    const [url] = fetchImpl.mock.calls[0] as unknown as [string];
    expect(url).toBe("https://api.twitter.com/2/users/u1/tweets?max_results=100&tweet.fields=text");
    // Omitting these from the base string is the bug that 401s every read.
    expect(signedBase).toContain("max_results%3D100");
    expect(signedBase).toContain("tweet.fields%3Dtext");
  });

  it("an account with no tweets reads as an empty list, not a failure", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ meta: { result_count: 0 } }));
    const out = await client({ fetchImpl: fetchImpl as unknown as typeof fetch }).listRecentTweets("u1");
    expect(out).toEqual([]);
  });

  it("clamps max_results to the endpoint's 5..100 range", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: [] }));
    await client({ fetchImpl: fetchImpl as unknown as typeof fetch }).listRecentTweets("u1", 1000);
    const [url] = fetchImpl.mock.calls[0] as unknown as [string];
    expect(url).toContain("max_results=100");
  });
});

describe("resolveOwnUserId", () => {
  it("prefers the configured id and never calls X for it", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "should-not-be-used" } }));
    const id = await client({ fetchImpl: fetchImpl as unknown as typeof fetch, userId: "42" }).resolveOwnUserId();
    expect(id).toBe("42");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("falls back to /2/users/me and caches the answer", async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ data: { id: "77" } }));
    const c = client({ fetchImpl: fetchImpl as unknown as typeof fetch, userId: null });
    expect(await c.resolveOwnUserId()).toBe("77");
    expect(await c.resolveOwnUserId()).toBe("77");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("uploadMediaFromUrl", () => {
  it("fetches the hosted image, uploads it to v1.1 and returns the media id", async () => {
    const fetchImpl = jest.fn(async (input: unknown) => {
      const url = String(input);
      if (url.startsWith("https://cards.dlogos.xyz")) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      return jsonResponse({ media_id_string: "media-9" });
    });
    const id = await client({ fetchImpl: fetchImpl as unknown as typeof fetch }).uploadMediaFromUrl(
      "https://cards.dlogos.xyz/a.png",
    );
    expect(id).toBe("media-9");
    const [uploadUrl, init] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(uploadUrl).toBe("https://upload.twitter.com/1.1/media/upload.json");
    expect(init.body).toBeInstanceOf(FormData);
  });

  it("an unreachable card is a not-sent failure: no tweet was ever attempted", async () => {
    const fetchImpl = jest.fn(async () => new Response("nope", { status: 404 }));
    const err = await client({ fetchImpl: fetchImpl as unknown as typeof fetch })
      .uploadMediaFromUrl("https://cards.dlogos.xyz/missing.png")
      .catch((e) => e);
    expect(err).toBeInstanceOf(XRequestNotSentError);
    expect(isIndeterminateXError(err)).toBe(false);
  });
});
