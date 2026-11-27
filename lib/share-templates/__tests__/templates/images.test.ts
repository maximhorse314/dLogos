import { loadImageCORS } from "@/lib/share-templates/shared/loadImage";

/**
 * jsdom's real `Image` never fires onload/onerror on its own, so drive it
 * ourselves: a fake Image whose `.src` setter schedules a scripted outcome.
 */
class FakeImage {
  crossOrigin: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private _src = "";
  get src() {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
    const outcome = FakeImage.outcomes.shift() ?? "load";
    // Real Image firing is async (network); mirror that with a microtask/macrotask.
    setTimeout(() => {
      if (outcome === "load") this.onload?.();
      else this.onerror?.();
    }, 0);
  }
  static outcomes: Array<"load" | "error"> = [];
}

describe("loadImageCORS", () => {
  const realImage = (global as any).Image;

  beforeEach(() => {
    (global as any).Image = FakeImage;
    FakeImage.outcomes = [];
  });

  afterEach(() => {
    (global as any).Image = realImage;
  });

  it("resolves immediately when the first attempt succeeds", async () => {
    FakeImage.outcomes = ["load"];
    await expect(loadImageCORS("https://example.com/a.jpg")).resolves.toBeInstanceOf(FakeImage);
  });

  it("retries once and succeeds after a transient failure — the fix for BLD-2479", async () => {
    FakeImage.outcomes = ["error", "load"];
    await expect(loadImageCORS("https://example.com/b.jpg")).resolves.toBeInstanceOf(FakeImage);
  }, 10000);

  it("rejects when BOTH attempts fail — a caller's fallback-to-initials still fires", async () => {
    FakeImage.outcomes = ["error", "error"];
    await expect(loadImageCORS("https://example.com/c.jpg")).rejects.toThrow();
  }, 10000);
});
