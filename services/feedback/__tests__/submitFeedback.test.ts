/** @jest-environment node */
import { AppError } from "@/lib/errors/AppError";
import type { Db } from "@/db/client";

jest.mock("@/services/uploads", () => ({
  ...jest.requireActual("@/services/uploads/policies"),
  mintUploads: jest.fn(async () => [{ path: "p", token: "t", signedUrl: "u" }]),
  confirmUploads: jest.fn(),
}));

import { prepareFeedbackUploads, submitFeedback } from "@/services/feedback";
import * as uploadsModule from "@/services/uploads";

const uploads = jest.mocked(uploadsModule);

function fakeDb(id = "fb-1", fail?: Error) {
  const values = jest.fn(() => ({ returning: async () => (fail ? Promise.reject(fail) : [{ id }]) }));
  const db = { insert: jest.fn(() => ({ values })) } as unknown as Db;
  return { db, values };
}

const sender = { profileId: null, pageUrl: "https://dlogos.xyz/explore", userAgent: "jest", ip: "1.2.3.4, 10.0.0.1" };

beforeEach(() => jest.clearAllMocks());

describe("prepareFeedbackUploads", () => {
  it("mints under the feedback policy, as 'anon' for a visitor and as the profile for a fan", async () => {
    const { db } = fakeDb();
    await prepareFeedbackUploads(db, { sender: { profileId: null }, files: [{ size: 1, type: "image/png" }] });
    expect(uploads.mintUploads).toHaveBeenLastCalledWith(uploads.UPLOAD_POLICIES.feedbackAttachment, { owner: "anon", files: [{ size: 1, type: "image/png" }] });
    await prepareFeedbackUploads(db, { sender: { profileId: "prof-1" }, files: [] });
    expect(uploads.mintUploads).toHaveBeenLastCalledWith(expect.anything(), { owner: "prof-1", files: [] });
  });
});

describe("submitFeedback", () => {
  it("writes the row without attachments, client IP first, never touching storage", async () => {
    const { db, values } = fakeDb();
    expect(await submitFeedback(db, { sender, rating: 5, comment: "  Nice  " })).toEqual({ id: "fb-1", attachments: [] });
    expect(uploads.confirmUploads).not.toHaveBeenCalled();
    expect(values).toHaveBeenCalledWith({
      profileId: null,
      rating: 5,
      comment: "Nice",
      metadata: { pageUrl: sender.pageUrl, userAgent: "jest", ip: "1.2.3.4", timestamp: expect.any(String) },
    });
  });

  it("confirms the uploads first, then records their public URLs on the row", async () => {
    const stored = [{ path: "feedback/2026-10-16/x.png", url: "https://s/x.png", mime: "image/png" as const, bytes: 10 }];
    uploads.confirmUploads.mockResolvedValue(stored);
    const { db, values } = fakeDb();
    const out = await submitFeedback(db, { sender: { ...sender, profileId: "prof-1" }, rating: 4, comment: "Bug", attachments: ["feedback/2026-10-16/prof-1.x.png"] });
    expect(uploads.confirmUploads).toHaveBeenCalledWith(uploads.UPLOAD_POLICIES.feedbackAttachment, { owner: "prof-1", paths: ["feedback/2026-10-16/prof-1.x.png"] });
    expect(out.attachments).toBe(stored);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ profileId: "prof-1", metadata: expect.objectContaining({ attachments: [{ url: "https://s/x.png", mime: "image/png", bytes: 10 }] }) }));
  });

  it("writes nothing when an upload is refused", async () => {
    uploads.confirmUploads.mockRejectedValue(new AppError("unsupported_type"));
    const { db } = fakeDb();
    await expect(submitFeedback(db, { sender, rating: 5, comment: "x", attachments: ["p"] })).rejects.toMatchObject({ code: "unsupported_type" });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("refuses an empty comment or a rating outside 1-5", async () => {
    const { db } = fakeDb();
    await expect(submitFeedback(db, { sender, rating: 5, comment: "   " })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(submitFeedback(db, { sender, rating: 6, comment: "x" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(submitFeedback(db, { sender, rating: 2.5, comment: "x" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("lets a database failure through raw (callService reports it)", async () => {
    const { db } = fakeDb("x", new Error("db down"));
    await expect(submitFeedback(db, { sender, rating: 5, comment: "x" })).rejects.toThrow("db down");
  });
});
