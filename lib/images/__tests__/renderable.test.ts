import { imageUrlOr, renderableImage, unwrapProxiedImage } from "@/lib/images/renderable";

describe("imageUrlOr", () => {
  it("keeps https, same-origin, data: and blob: sources unchanged", () => {
    expect(imageUrlOr("https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(imageUrlOr("/images/x.png", "")).toBe("/images/x.png");
    expect(imageUrlOr("data:image/png;base64,AA", "")).toBe("data:image/png;base64,AA");
    expect(imageUrlOr("blob:https://x/1", "")).toBe("blob:https://x/1");
  });

  it("unwraps an old proxied URL", () => {
    const proxied = `/api/v2/image-proxy?url=${encodeURIComponent("https://cdn.example.com/a.jpg")}`;
    expect(imageUrlOr(proxied, "")).toBe("https://cdn.example.com/a.jpg");
  });

  it("gives the fallback for empty, http, protocol-relative and bare values", () => {
    expect(imageUrlOr(null)).toBe("/images/podcast_banner.png");
    expect(imageUrlOr("", "")).toBe("");
    expect(imageUrlOr("http://insecure.example.com/a.jpg", "/f.png")).toBe("/f.png");
    expect(imageUrlOr("//cdn.example.com/a.jpg", "/f.png")).toBe("/f.png");
    expect(imageUrlOr("abc-123.jpg", "/f.png")).toBe("/f.png");
  });
});

describe("unwrapProxiedImage (stored /api/v2/image-proxy?url= values)", () => {
  const source = "https://cdn.example.com/a.jpg?w=3000&h=3000";
  const q = `?url=${encodeURIComponent(source)}`;

  it("unwraps the relative form and the absolute form on any of our origins", () => {
    expect(unwrapProxiedImage(`/api/v2/image-proxy${q}`)).toBe(source);
    expect(unwrapProxiedImage(`https://dlogos.xyz/api/v2/image-proxy${q}`)).toBe(source);
    expect(unwrapProxiedImage(` http://localhost:3000/api/v2/image-proxy${q} `)).toBe(source);
  });

  it("gives empty for a proxied URL with no source, and leaves anything else as it is (trimmed)", () => {
    expect(unwrapProxiedImage("/api/v2/image-proxy?w=1")).toBe("");
    expect(unwrapProxiedImage(" https://cdn.example.com/a.jpg ")).toBe("https://cdn.example.com/a.jpg");
    expect(unwrapProxiedImage(`https://cdn.example.com/x?u=/api/v2/image-proxy${q}`)).toBe(`https://cdn.example.com/x?u=/api/v2/image-proxy${q}`);
    expect(unwrapProxiedImage("abc-123.jpg")).toBe("abc-123.jpg");
  });

  it("feeds renderableImage: a proxied bare avatar filename still resolves to the bucket", () => {
    expect(renderableImage(`/api/v2/image-proxy?url=${encodeURIComponent("https://cdn.example.com/b.jpg")}`, "show")).toBe("https://cdn.example.com/b.jpg");
    expect(renderableImage("/api/v2/image-proxy?w=1", "person")).toBeNull();
  });
});

describe("renderableImage", () => {
  it("drops generic placeholders", () => {
    expect(renderableImage("/images/podcast_banner.png", "show")).toBeNull();
    expect(renderableImage("https://cdn.example.com/a.jpg", "show")).toBe("https://cdn.example.com/a.jpg");
  });
});
