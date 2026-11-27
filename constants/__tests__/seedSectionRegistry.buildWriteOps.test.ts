// constants/__tests__/seedSectionRegistry.buildWriteOps.test.ts
import { getSeedSection } from "../seedSectionRegistry";

const ctx = { podcast_id: "p1", x_handle: "@h", attribution_id: "admin-1" } as never;

test("topics: inserts→insert op, deletes→delete ops, server-stamped attribution", () => {
  const s = getSeedSection("topics_questions")!;
  const ops = s.buildWriteOps(
    { inserts: [{ _tempId: "t1", type: "question", title: "Q1", description: "" }], updates: [], deletes: ["d1", "d2"] },
    ctx,
  );
  const insert = ops.find((o) => o.action === "insert") as Extract<typeof ops[number], { action: "insert" }>;
  expect(insert.table).toBe("topics");
  expect(insert.rows[0]).toMatchObject({ title: "Q1", creator_id: "admin-1", source: "ai" });
  expect(insert.rows[0]).not.toHaveProperty("_tempId");
  const deletes = ops.filter((o) => o.action === "delete");
  expect(deletes).toHaveLength(2);
  expect(deletes[0]).toMatchObject({ table: "topics", match: { id: "d1" } });
});

test("embedded_media: edited row → update op with id match and editable values only", () => {
  const s = getSeedSection("embedded_media")!;
  const ops = s.buildWriteOps(
    { inserts: [], updates: [{ id: "m1", url: "u", description: "d", order: 3 }], deletes: [] },
    ctx,
  );
  const upd = ops.find((o) => o.action === "update") as Extract<typeof ops[number], { action: "update" }>;
  expect(upd.table).toBe("podcast_embedded_media");
  expect(upd.match).toEqual({ id: "m1" });
  expect(upd.values).toMatchObject({ order: 3 });
  expect(upd.values).not.toHaveProperty("id");
});

test("catalysts: edited row → update-by-id (renames in place, no orphan/duplicate)", () => {
  const s = getSeedSection("catalysts")!;
  const ops = s.buildWriteOps(
    {
      inserts: [],
      updates: [{ id: "c1", name: "Alice", comment: "great", descriptor: "Host", social_url: "https://x.com/a", image_url: null, created_by: "HACKER" } as never],
      deletes: [],
    },
    ctx,
  );
  expect(ops).toHaveLength(1);
  const upd = ops[0] as Extract<typeof ops[number], { action: "update" }>;
  expect(upd.action).toBe("update");
  expect(upd.table).toBe("nomination_catalysts");
  expect(upd.match).toEqual({ id: "c1" });
  expect(upd.values).toMatchObject({
    name: "Alice",
    comment: "great",
    descriptor: "Host",
    social_url: "https://x.com/a",
    image_url: null,
  });
  // attribution + identity are never written from the client on edit.
  expect(upd.values).not.toHaveProperty("created_by");
  expect(upd.values).not.toHaveProperty("id");
});

test("ignores client-supplied attribution; always uses ctx", () => {
  const s = getSeedSection("topics_questions")!;
  const ops = s.buildWriteOps(
    { inserts: [{ _tempId: "t1", type: "statement", title: "X", description: "", creator_id: "HACKER" } as never], updates: [], deletes: [] },
    ctx,
  );
  const insert = ops.find((o) => o.action === "insert") as Extract<typeof ops[number], { action: "insert" }>;
  expect(insert.rows[0].creator_id).toBe("admin-1");
});
test("catalysts: a new row keeps the catalyst profile link from the resolved draft", () => {
  const s = getSeedSection("catalysts")!;
  const ops = s.buildWriteOps(
    {
      inserts: [
        { _tempId: "t1", name: "Jane Doe", comment: "Covers this.", descriptor: "Writer", social_url: "https://x.com/janedoe", image_url: "", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" } as never,
      ],
      updates: [],
      deletes: [],
    },
    ctx,
  );
  const upsert = ops.find((o) => o.action === "upsert") as Extract<typeof ops[number], { action: "upsert" }>;
  expect(upsert.rows[0]).toMatchObject({ catalyst_profile_id: "11111111-1111-1111-1111-111111111111" });
});
