import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { validateOperations } from "../services/writes/validate";

describe("write policy — embedded_media + updates CRUD", () => {
  it("allows update and delete for podcast_embedded_media and nomination_updates", () => {
    expect(WRITE_TABLE_POLICY.podcast_embedded_media.actions).toEqual(
      expect.arrayContaining(["insert", "update", "delete"]),
    );
    expect(WRITE_TABLE_POLICY.nomination_updates.actions).toEqual(
      expect.arrayContaining(["insert", "update", "delete"]),
    );
    expect(WRITE_TABLE_POLICY.podcast_embedded_media.matchableColumns).toContain("id");
    expect(WRITE_TABLE_POLICY.nomination_updates.matchableColumns).toContain("id");
  });

  it("validates an update op on podcast_embedded_media", () => {
    const r = validateOperations([
      { table: "podcast_embedded_media", action: "update", values: { order: 2 }, match: { id: "abc" } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a delete op on nomination_updates", () => {
    const r = validateOperations([
      { table: "nomination_updates", action: "delete", match: { id: "abc" } },
    ]);
    expect(r.ok).toBe(true);
  });

  it("validates a PODCAST-LEVEL embedded_media insert (x_handle null, show_on_podcast)", () => {
    const r = validateOperations([
      {
        table: "podcast_embedded_media",
        action: "insert",
        rows: [
          {
            podcast_id: "00000000-0000-0000-0000-000000000001",
            x_handle: null,
            asset_url: "https://youtube.com/watch?v=abc",
            description: "A great clip",
            order: 0,
            status: "approved",
            asset_type: "media",
            show_on_podcast: true,
            show_on_speaker: false,
            show_on_nomination: false,
          },
        ],
      },
    ]);
    expect(r.ok).toBe(true);
  });
});
