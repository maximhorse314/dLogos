import { validateOperations } from "../services/writes/validate";

const goodTopicInsert = {
  table: "topics",
  action: "insert",
  rows: [{ type: "question", title: "Why now?", creator_id: "11111111-1111-1111-1111-111111111111" }],
};

describe("validateOperations", () => {
  it("accepts a valid insert batch", () => {
    const res = validateOperations([goodTopicInsert]);
    expect(res.ok).toBe(true);
  });

  it("rejects an unknown table", () => {
    const res = validateOperations([{ table: "secrets", action: "insert", rows: [{}] }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/table/i);
  });

  it("rejects a disallowed action for the table", () => {
    // topics allows insert/update/delete but NOT upsert.
    const res = validateOperations([{ table: "topics", action: "upsert", rows: [{ title: "x" }], onConflict: "id" }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/action/i);
  });

  it("rejects rows that fail the table insert schema", () => {
    const res = validateOperations([{ table: "topics", action: "insert", rows: [{ title: "no type, no creator" }] }]);
    expect(res.ok).toBe(false);
  });

  it("rejects update values touching a non-updatable column", () => {
    const res = validateOperations([
      { table: "podcast_nomination_metadata", action: "update", values: { x_handle: "@evil" }, match: { id: "1" } },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/updatable/i);
  });

  it("rejects delete with empty or illegal match", () => {
    expect(validateOperations([{ table: "topics", action: "delete", match: {} }]).ok).toBe(false);
    expect(validateOperations([{ table: "topics", action: "delete", match: { bogus: 1 } }]).ok).toBe(false);
  });
});

const uuid = "11111111-1111-1111-1111-111111111111";

describe("new nomination seed tables", () => {
  it("accepts a valid podcast_embedded_media insert", () => {
    const res = validateOperations([{
      table: "podcast_embedded_media", action: "insert",
      rows: [{
        podcast_id: uuid, x_handle: "@n", asset_url: "https://x.com/a/1",
        description: "note", order: 0, status: "approved", asset_type: "media",
        show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
        creator_id: uuid, approver_id: uuid, approved_at: "2026-06-17T00:00:00.000Z",
      }],
    }]);
    expect(res.ok).toBe(true);
  });

  it("rejects upsert on podcast_embedded_media (insert-only)", () => {
    const res = validateOperations([{
      table: "podcast_embedded_media", action: "upsert", rows: [{}],
    }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/action/i);
  });

  it("accepts a valid nomination_updates insert", () => {
    const res = validateOperations([{
      table: "nomination_updates", action: "insert",
      rows: [{ podcast_id: uuid, x_handle: "@n", title: null, content: "hi", author_id: uuid }],
    }]);
    expect(res.ok).toBe(true);
  });

  it("accepts a nomination_catalysts upsert carrying comment", () => {
    const res = validateOperations([{
      table: "nomination_catalysts", action: "upsert",
      rows: [{
        podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
        descriptor: null, social_url: null, image_url: null, display_order: 0, created_by: uuid,
      }],
    }]);
    expect(res.ok).toBe(true);
  });
});
