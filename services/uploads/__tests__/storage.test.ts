/** @jest-environment node */
const api = {
  exists: jest.fn(),
  info: jest.fn(),
  createSignedUrl: jest.fn(),
  list: jest.fn(),
  createSignedUploadUrl: jest.fn(),
};
let demo = false;
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo }));
jest.mock("@/lib/errors/report", () => ({ ...jest.requireActual("@/lib/errors/report"), reportError: jest.fn() }));
const from = jest.fn((_bucket: string) => api);
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({ storage: { from } }) }));

import { listStaged, readStagedHead, signStagedUpload, statStaged } from "../storage";

const fetchMock = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  demo = false;
  global.fetch = fetchMock as unknown as typeof fetch;
});

function streamOf(...chunks: number[][]) {
  const cancel = jest.fn();
  let i = 0;
  const reader = {
    read: jest.fn(async () => (i < chunks.length ? { done: false, value: Uint8Array.from(chunks[i++]) } : { done: true, value: undefined })),
    cancel,
  };
  return { response: { ok: true, status: 206, body: { getReader: () => reader } }, cancel };
}

describe("readStagedHead", () => {
  it("asks for a byte range through a short signed URL, stops at n bytes and cancels the rest", async () => {
    api.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://storage.test/sign/x" }, error: null });
    const { response, cancel } = streamOf([1, 2, 3], [4, 5, 6, 7]);
    fetchMock.mockResolvedValue(response);
    expect(Array.from(await readStagedHead("feedback/a.png", 5))).toEqual([1, 2, 3, 4, 5]);
    expect(from).toHaveBeenCalledWith("uploads-pending");
    expect(api.createSignedUrl).toHaveBeenCalledWith("feedback/a.png", 60);
    expect(fetchMock).toHaveBeenCalledWith("https://storage.test/sign/x", { headers: { Range: "bytes=0-4" } });
    expect(cancel).toHaveBeenCalled();
  });

  it("returns what there is for an object shorter than n", async () => {
    api.createSignedUrl.mockResolvedValue({ data: { signedUrl: "u" }, error: null });
    fetchMock.mockResolvedValue(streamOf([9]).response);
    expect(Array.from(await readStagedHead("p", 16))).toEqual([9]);
  });

  it("throws when the read fails", async () => {
    api.createSignedUrl.mockResolvedValue({ data: { signedUrl: "u" }, error: null });
    fetchMock.mockResolvedValue({ ok: false, status: 403, body: null });
    await expect(readStagedHead("p", 16)).rejects.toThrow("read upload failed (403)");
  });
});

describe("statStaged", () => {
  it("is null when nothing was uploaded", async () => {
    api.exists.mockResolvedValue({ data: false, error: null });
    expect(await statStaged("p")).toBeNull();
    expect(api.info).not.toHaveBeenCalled();
  });

  it("reads size and Content-Type, from the top level or the metadata", async () => {
    api.exists.mockResolvedValue({ data: true, error: null });
    api.info.mockResolvedValueOnce({ data: { size: 12, contentType: "image/png" }, error: null });
    expect(await statStaged("p")).toEqual({ bytes: 12, contentType: "image/png" });
    api.info.mockResolvedValueOnce({ data: { metadata: { size: 7, mimetype: "application/pdf" } }, error: null });
    expect(await statStaged("p")).toEqual({ bytes: 7, contentType: "application/pdf" });
  });

  it("throws a storage error raw (unexpected: reported by callService)", async () => {
    api.exists.mockResolvedValue({ data: true, error: null });
    api.info.mockResolvedValue({ data: null, error: new Error("boom") });
    await expect(statStaged("p")).rejects.toThrow("[uploads] stat upload failed");
  });
});

describe("listStaged", () => {
  it("reads every page", async () => {
    const page = (n: number, from0: number) => Array.from({ length: n }, (_, i) => ({ name: `f${from0 + i}` }));
    api.list.mockResolvedValueOnce({ data: page(1000, 0), error: null }).mockResolvedValueOnce({ data: page(3, 1000), error: null });
    const names = await listStaged("feedback/2026-10-13");
    expect(names).toHaveLength(1003);
    expect(api.list).toHaveBeenLastCalledWith("feedback/2026-10-13", { limit: 1000, offset: 1000 });
  });
});

describe("fail closed", () => {
  it("refuses every storage call in demo mode, before any client is built", async () => {
    demo = true;
    await expect(signStagedUpload("feedback/2026-10-16/anon.x.png")).rejects.toMatchObject({ code: "uploads_unavailable" });
    expect(from).not.toHaveBeenCalled();
  });

  it("answers uploads_unavailable while the staging bucket does not exist", async () => {
    api.createSignedUploadUrl.mockResolvedValue({ data: null, error: { message: "Bucket not found", statusCode: "404" } });
    await expect(signStagedUpload("feedback/2026-10-16/anon.x.png")).rejects.toMatchObject({ code: "uploads_unavailable" });
  });

  it("throws any other signing failure raw (reported by callService)", async () => {
    api.createSignedUploadUrl.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(signStagedUpload("feedback/2026-10-16/anon.x.png")).rejects.toThrow("[uploads] sign upload failed");
  });
});
