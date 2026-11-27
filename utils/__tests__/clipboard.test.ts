import { copyTextWhenReady } from "../clipboard";

describe("copyTextWhenReady", () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  it("without ClipboardItem, waits for the text and writes it", async () => {
    await expect(copyTextWhenReady(Promise.resolve("prompt"))).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("prompt");
  });

  it("copies nothing for empty text", async () => {
    await expect(copyTextWhenReady(Promise.resolve(""))).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("reports a failed build as not copied", async () => {
    await expect(copyTextWhenReady(Promise.reject(new Error("fetch failed")))).resolves.toBe(false);
  });
});
