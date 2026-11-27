import { rowToTemplate, templateToRow } from "../rowMapper";
import { BUCKET_NAME, THUMB_PATH_PREFIX } from "../constants";
import type { Binding } from "../types";

const sampleRow = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Classic dark",
  description: null,
  html: "<html><body>hi</body></html>",
  bindings: [{ token: "guestName", label: "Guest", type: "text", source: "nomination" }] as Binding[],
  thumbnail_path: "admin-share-cards/thumbs/11111111.png",
  needs_podcast: true,
  needs_guest: true,
  is_public: false,
  created_by: "u-1",
  created_at: "2026-05-21T00:00:00Z",
  updated_at: "2026-05-21T01:00:00Z",
  archived_at: null,
};

describe("rowToTemplate", () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  it("camelCases boolean and timestamp fields", () => {
    const t = rowToTemplate(sampleRow);
    expect(t.needsPodcast).toBe(true);
    expect(t.needsGuest).toBe(true);
    expect(t.isPublic).toBe(false);
    expect(t.createdAt).toBe("2026-05-21T00:00:00Z");
    expect(t.archivedAt).toBeNull();
  });

  it("resolves thumbnail_path to a public storage URL", () => {
    const t = rowToTemplate(sampleRow);
    expect(t.thumbnailUrl).toBe(
      `https://example.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${THUMB_PATH_PREFIX}/11111111.png`
    );
  });

  it("returns null thumbnailUrl when thumbnail_path is null", () => {
    const t = rowToTemplate({ ...sampleRow, thumbnail_path: null });
    expect(t.thumbnailUrl).toBeNull();
  });
});

describe("templateToRow", () => {
  it("snake_cases for inserts and drops API-only fields like thumbnailUrl", () => {
    const row = templateToRow({
      name: "X",
      description: null,
      html: "<p/>",
      bindings: [],
      needsPodcast: false,
      needsGuest: true,
      isPublic: true,
    });
    expect(row).toEqual({
      name: "X",
      description: null,
      html: "<p/>",
      bindings: [],
      needs_podcast: false,
      needs_guest: true,
      is_public: true,
    });
    expect(row).not.toHaveProperty("thumbnailUrl");
  });
});
