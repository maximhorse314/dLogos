import type { SupabaseClient } from "@supabase/supabase-js";
import { storeFirstImage, storeXPhoto } from "@/services/profilePhotoService";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";

const X_LINK = "https://pbs.twimg.com/profile_images/1710036756731510784/FyfFgM-B.jpg";
const STORED = "https://test.supabase.co/storage/v1/object/public/speaker-profile-images/x/1710036756731510784-FyfFgM-B.jpg";

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

function mockStorage(error: unknown = null) {
  const upload = jest.fn(async () => ({ error }));
  const from = jest.fn(() => ({ upload }));
  return { sb: { storage: { from } } as unknown as SupabaseClient, upload, from };
}

function imageResponse(type: string, bytes = 10) {
  return { ok: true, headers: { get: () => type }, arrayBuffer: async () => new ArrayBuffer(bytes) };
}

describe("storeXPhoto", () => {
  it("stores the 400px rendition and returns our copy's link", async () => {
    const { sb, upload, from } = mockStorage();
    const fetchMock = jest.fn().mockResolvedValue(imageResponse("image/jpeg"));
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await storeXPhoto(X_LINK, sb)).toBe(STORED);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://pbs.twimg.com/profile_images/1710036756731510784/FyfFgM-B_400x400.jpg",
      expect.anything(),
    );
    expect(from).toHaveBeenCalledWith("speaker-profile-images");
    expect(upload).toHaveBeenCalledWith(
      "x/1710036756731510784-FyfFgM-B.jpg",
      expect.anything(),
      expect.objectContaining({ contentType: "image/jpeg", upsert: true, cacheControl: "31536000" }),
    );
  });

  it("falls back to the saved link when X has no 400px rendition", async () => {
    const { sb } = mockStorage();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce(imageResponse("image/png"));
    global.fetch = fetchMock as unknown as typeof fetch;

    const stored = await storeXPhoto(X_LINK, sb);

    expect(fetchMock).toHaveBeenLastCalledWith(X_LINK, expect.anything());
    expect(stored).toBe(STORED.replace(/\.jpg$/, ".png"));
  });

  it("returns the link unchanged when the photo cannot be copied, so the save still goes ahead", async () => {
    const { sb, upload } = mockStorage();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;

    expect(await storeXPhoto(X_LINK, sb)).toBe(X_LINK);
    expect(upload).not.toHaveBeenCalled();
  });

  it("returns the link unchanged when the upload fails", async () => {
    const { sb } = mockStorage({ message: "denied" });
    global.fetch = jest.fn().mockResolvedValue(imageResponse("image/jpeg")) as unknown as typeof fetch;

    expect(await storeXPhoto(X_LINK, sb)).toBe(X_LINK);
  });

  it("leaves anything that is not an X photo alone, without a request", async () => {
    const { sb } = mockStorage();
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    for (const url of ["https://example.com/a.jpg", "", null, undefined]) {
      expect(await storeXPhoto(url, sb)).toBe(url ?? null);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("storeFirstImage", () => {
  it("skips a non-image and a too-large file, and stores the first usable image", async () => {
    const { sb, upload } = mockStorage();
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(imageResponse("text/html"))
      .mockResolvedValueOnce(imageResponse("image/jpeg", 6 * 1024 * 1024))
      .mockResolvedValueOnce(imageResponse("image/webp")) as unknown as typeof fetch;

    const url = await storeFirstImage(sb, ["https://a/1", "https://a/2", "https://a/3"], "web/jane-doe-abc");

    expect(url).toBe("https://test.supabase.co/storage/v1/object/public/speaker-profile-images/web/jane-doe-abc.webp");
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith("web/jane-doe-abc.webp", expect.anything(), { contentType: "image/webp", upsert: true });
  });

  it("returns null when nothing is usable", async () => {
    const { sb } = mockStorage();
    global.fetch = jest.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    expect(await storeFirstImage(sb, ["https://a/1"], "web/x")).toBeNull();
  });
});
