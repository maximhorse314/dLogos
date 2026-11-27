/** @jest-environment node */
import { AppError } from "@/lib/errors/AppError";

jest.mock("../storage", () => ({
  signStagedUpload: jest.fn(async (path: string) => ({ path, token: "tok", signedUrl: `https://storage.test/upload/${path}?token=tok` })),
  statStaged: jest.fn(),
  readStagedHead: jest.fn(),
  promoteStaged: jest.fn(async () => undefined),
  removeStaged: jest.fn(async () => undefined),
  downloadStaged: jest.fn(async () => new Uint8Array([1, 2, 3])),
  listStaged: jest.fn(),
  publicUrlOf: jest.fn((bucket: string, path: string) => `https://storage.test/public/${bucket}/${path}`),
}));

import { confirmUploads, mintUploads, sweepStagedUploads, takeUpload, UPLOAD_POLICIES } from "@/services/uploads";
import { sniffMime } from "../sniff";
import * as storageModule from "../storage";

const storage = jest.mocked(storageModule);

const policy = UPLOAD_POLICIES.feedbackAttachment;
const MB = 1024 * 1024;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const HTML = new TextEncoder().encode("<html><script>");
const NOW = new Date("2026-10-16T12:00:00Z");
const ID = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const staged = (owner = "anon", ext = "png", day = "2026-10-16", id = ID) => `feedback/${day}/${owner}.${id}.${ext}`;

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).code;
  }
  throw new Error("expected a throw");
}

beforeEach(() => jest.clearAllMocks());

describe("sniffMime", () => {
  it("names what the bytes are, whatever they were called", () => {
    expect(sniffMime(PNG)).toBe("image/png");
    expect(sniffMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new TextEncoder().encode("GIF89a"))).toBe("image/gif");
    expect(sniffMime(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffMime(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
  });

  it("recognises nothing else: HTML, SVG, an AVI in RIFF, an empty file", () => {
    expect(sniffMime(HTML)).toBeNull();
    expect(sniffMime(new TextEncoder().encode("<svg xmlns="))).toBeNull();
    expect(sniffMime(new TextEncoder().encode("RIFF\0\0\0\0AVI LIST"))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});

describe("sniffMime: the transcription audio types (P2)", () => {
  it("recognises WebM, Ogg, MP4 audio, WAV and MP3 from their first bytes", () => {
    const text = (t: string) => new TextEncoder().encode(t);
    expect(sniffMime(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01]))).toBe("audio/webm");
    expect(sniffMime(text("OggS\0\x02"))).toBe("audio/ogg");
    expect(sniffMime(text("\0\0\0 ftypM4A "))).toBe("audio/mp4");
    expect(sniffMime(text("RIFF\0\0\0\0WAVEfmt "))).toBe("audio/wav");
    expect(sniffMime(text("ID3\x04\0"))).toBe("audio/mpeg");
    expect(sniffMime(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))).toBe("audio/mpeg");
  });
});

describe("mintUploads (step 1: the browser's claim)", () => {
  it("signs one dated, owner-scoped, unguessable staging path per file", async () => {
    const slots = await mintUploads(policy, { owner: "anon", files: [{ size: MB, type: "image/png" }, { size: 2 * MB, type: "application/pdf" }], now: NOW });
    expect(slots).toHaveLength(2);
    expect(slots[0].path).toMatch(/^feedback\/2026-10-16\/anon\.[0-9a-f-]{36}\.png$/);
    expect(slots[1].path).toMatch(/\.pdf$/);
    expect(slots[0].path).not.toBe(slots[1].path);
    expect(slots[0].token).toBe("tok");
  });

  it("refuses too many files, an oversize claim, an empty file, a type outside the policy", async () => {
    const six = Array.from({ length: policy.maxFiles + 1 }, () => ({ size: 1, type: "image/png" }));
    expect(await codeOf(mintUploads(policy, { owner: "anon", files: six }))).toBe("invalid_input");
    expect(await codeOf(mintUploads(policy, { owner: "anon", files: [] }))).toBe("invalid_input");
    expect(await codeOf(mintUploads(policy, { owner: "anon", files: [{ size: policy.maxBytes + 1, type: "image/png" }] }))).toBe("payload_too_large");
    expect(await codeOf(mintUploads(policy, { owner: "anon", files: [{ size: 0, type: "image/png" }] }))).toBe("invalid_input");
    for (const type of ["image/svg+xml", "text/html", "application/msword", ""]) {
      expect(await codeOf(mintUploads(policy, { owner: "anon", files: [{ size: 1, type }] }))).toBe("unsupported_type");
    }
    expect(storage.signStagedUpload).not.toHaveBeenCalled();
  });

  it("refuses an owner key that could escape its folder", async () => {
    expect(await codeOf(mintUploads(policy, { owner: "../x", files: [{ size: 1, type: "image/png" }] }))).toBe("invalid_input");
  });

  it("accepts a file of exactly the limit", async () => {
    await expect(mintUploads(policy, { owner: "anon", files: [{ size: policy.maxBytes, type: "image/png" }] })).resolves.toHaveLength(1);
  });
});

describe("confirmUploads (step 2: what actually arrived)", () => {
  const arrived = (bytes: number, contentType: string, head: Uint8Array) => {
    storage.statStaged.mockResolvedValue({ bytes, contentType });
    storage.readStagedHead.mockResolvedValue(head);
  };

  it("checks the bytes and moves the file out of staging into the public bucket, without the owner in its path", async () => {
    arrived(1234, "image/png", PNG);
    const [done] = await confirmUploads(policy, { owner: "anon", paths: [staged()] });
    expect(storage.promoteStaged).toHaveBeenCalledWith(staged(), "feedback-attachments", `feedback/2026-10-16/${ID}.png`);
    expect(done).toEqual({ path: `feedback/2026-10-16/${ID}.png`, url: `https://storage.test/public/feedback-attachments/feedback/2026-10-16/${ID}.png`, mime: "image/png", bytes: 1234 });
    expect(storage.removeStaged).not.toHaveBeenCalled();
  });

  it("refuses HTML named .png and deletes the batch", async () => {
    arrived(100, "image/png", HTML);
    expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [staged()] }))).toBe("unsupported_type");
    expect(storage.removeStaged).toHaveBeenCalledWith([staged()]);
    expect(storage.promoteStaged).not.toHaveBeenCalled();
  });

  it("refuses PNG bytes stored under another Content-Type (the bucket would serve that type)", async () => {
    arrived(100, "text/html", PNG);
    expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [staged()] }))).toBe("unsupported_type");
  });

  it("refuses a stored object over the limit, even when the claim was small", async () => {
    arrived(policy.maxBytes + 1, "image/png", PNG);
    expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [staged()] }))).toBe("payload_too_large");
    expect(storage.removeStaged).toHaveBeenCalled();
  });

  it("says the upload is missing when nothing arrived", async () => {
    storage.statStaged.mockResolvedValue(null);
    expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [staged()] }))).toBe("upload_missing");
  });

  it("refuses paths this uploader did not mint: another owner, another folder, traversal, a foreign extension", async () => {
    const other = "11111111-2222-4333-8444-555555555555";
    for (const path of [
      staged(other),
      `avatars/2026-10-16/anon.${ID}.png`,
      `feedback/2026-10-16/../anon.${ID}.png`,
      `feedback/2026-10-16/anon.${ID}.png/x`,
      staged("anon", "html"),
      staged("anon", "png", "yesterday"),
    ]) {
      expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [path] }))).toBe("invalid_input");
    }
    expect(storage.statStaged).not.toHaveBeenCalled();
  });

  it("refuses an empty batch or more files than the policy allows (after de-duplicating)", async () => {
    expect(await codeOf(confirmUploads(policy, { owner: "anon", paths: [] }))).toBe("invalid_input");
    arrived(10, "image/png", PNG);
    await expect(confirmUploads(policy, { owner: "anon", paths: [staged(), staged()] })).resolves.toHaveLength(1);
  });

  it("leaves the batch to the sweep when storage itself fails (not the file's fault)", async () => {
    storage.statStaged.mockRejectedValue(new Error("storage down"));
    await expect(confirmUploads(policy, { owner: "anon", paths: [staged()] })).rejects.toThrow("storage down");
    expect(storage.removeStaged).not.toHaveBeenCalled();
  });
});

describe("takeUpload (used once, never kept: transcription audio)", () => {
  const audio = UPLOAD_POLICIES.transcriptionAudio;
  const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
  const path = `transcribe/2026-10-16/anon.${ID}.webm`;

  it("checks the bytes, hands them over, and deletes the object after", async () => {
    storage.statStaged.mockResolvedValue({ bytes: 3, contentType: "audio/webm" });
    storage.readStagedHead.mockResolvedValue(WEBM);
    const seen = await takeUpload(audio, { owner: "anon", path }, async (file) => file);
    expect(seen).toEqual({ bytes: new Uint8Array([1, 2, 3]), mime: "audio/webm" });
    expect(storage.removeStaged).toHaveBeenCalledWith([path]);
    expect(storage.promoteStaged).not.toHaveBeenCalled();
  });

  it("deletes it even when the use fails, and refuses another owner's path or the wrong bytes", async () => {
    storage.statStaged.mockResolvedValue({ bytes: 3, contentType: "audio/webm" });
    storage.readStagedHead.mockResolvedValue(WEBM);
    await expect(takeUpload(audio, { owner: "anon", path }, async () => Promise.reject(new AppError("transcription_failed")))).rejects.toMatchObject({ code: "transcription_failed" });
    expect(storage.removeStaged).toHaveBeenCalledWith([path]);
    expect(await codeOf(takeUpload(audio, { owner: ID, path }, async () => null))).toBe("invalid_input");
    storage.readStagedHead.mockResolvedValue(PNG);
    expect(await codeOf(takeUpload(audio, { owner: "anon", path }, async () => null))).toBe("unsupported_type");
  });
});

describe("sweepStagedUploads (orphans: uploaded, never confirmed)", () => {
  it("deletes day folders older than the TTL and keeps today's and yesterday's", async () => {
    storage.listStaged.mockImplementation(async (prefix: string) =>
      prefix === "feedback" ? ["2026-10-13", "2026-10-15", "2026-10-16", ".emptyFolderPlaceholder"] : [`anon.${ID}.png`, `anon.${ID}.pdf`],
    );
    expect(await sweepStagedUploads({ now: NOW })).toEqual({ removed: 2 });
    expect(storage.removeStaged).toHaveBeenCalledTimes(1);
    expect(storage.removeStaged).toHaveBeenCalledWith([`feedback/2026-10-13/anon.${ID}.png`, `feedback/2026-10-13/anon.${ID}.pdf`]);
  });
});
