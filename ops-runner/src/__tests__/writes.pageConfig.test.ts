import { validateOperations } from "../services/writes/validate";

describe("podcast_nomination_metadata page_config writes", () => {
  it("accepts an upsert carrying page_config", () => {
    const r = validateOperations([
      {
        table: "podcast_nomination_metadata",
        action: "upsert",
        rows: [
          {
            podcast_id: "11111111-1111-1111-1111-111111111111",
            x_handle: "@jane",
            page_config: { hidden: true, sections: [] },
          },
        ],
        onConflict: "podcast_id,x_handle",
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects an update setting a non-updatable column", () => {
    // `hook` is a real column but not in the strict write schema / updatableColumns.
    // (custom_title and sources ARE updatable now — the Manage modal writes them.)
    const r = validateOperations([
      {
        table: "podcast_nomination_metadata",
        action: "update",
        values: { hook: "nope" },
        match: { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@jane" },
      },
    ]);
    expect(r.ok).toBe(false);
  });
});
