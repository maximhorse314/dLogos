// Guards the write contract for nominee identity across the nomination-content
// tables. The bug this locks down: campaign seeding was re-keyed onto
// `nominee_profile_id` but schemas/admin-ops was not, so every nominee-scoped row
// was rejected by validateOperations with "Unrecognized key(s)" — for handled and
// X-less nominees alike — and the X-less case additionally had no storable
// x_handle at all ('' fails the table CHECK, NULL failed NOT NULL).

import { validateOperations } from "../services/writes/validate";

const POD = "11111111-1111-1111-1111-111111111111";
const PROFILE = "22222222-2222-2222-2222-222222222222";
const ATTR = "33333333-3333-3333-3333-333333333333";

/** The three tables whose identity is nominee_profile_id and whose x_handle is
 *  trigger-derived. Each entry is a minimal valid row minus the identity. */
const NOMINATION_CONTENT: { table: string; action: "insert" | "upsert"; body: Record<string, unknown> }[] = [
  { table: "podcast_nomination_metadata", action: "upsert", body: { podcast_id: POD, why_this_matters: "Because." } },
  { table: "nomination_catalysts", action: "upsert", body: { podcast_id: POD, name: "A", comment: "c", created_by: ATTR } },
  { table: "nomination_updates", action: "insert", body: { podcast_id: POD, content: "c", author_id: ATTR } },
];

function errorsOf(res: ReturnType<typeof validateOperations>): string {
  return res.ok ? "" : res.issues.map((i) => i.error).join("; ");
}

describe("nominee identity write contract", () => {
  describe.each(NOMINATION_CONTENT)("$table", ({ table, action, body }) => {
    it("accepts a row identified by nominee_profile_id alone (X-less nominee)", () => {
      const res = validateOperations([{ table, action, rows: [{ ...body, nominee_profile_id: PROFILE }] }]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("still accepts an x_handle-only row (the app's not-yet-migrated save path)", () => {
      const res = validateOperations([{ table, action, rows: [{ ...body, x_handle: "@guest" }] }]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("rejects a row carrying neither identity", () => {
      const res = validateOperations([{ table, action, rows: [{ ...body }] }]);
      expect(res.ok).toBe(false);
      expect(errorsOf(res)).toMatch(/nominee identity is required/i);
    });

    it("rejects an empty-string x_handle — it fails the table CHECK, so never let it reach the DB", () => {
      const res = validateOperations([{ table, action, rows: [{ ...body, nominee_profile_id: PROFILE, x_handle: "" }] }]);
      expect(res.ok).toBe(false);
    });

    it("allows matching by nominee_profile_id", () => {
      const res = validateOperations([
        { table, action: "update", values: {}, match: { podcast_id: POD, nominee_profile_id: PROFILE } },
      ]);
      // podcast_nomination_metadata restricts updatable columns; an empty `values`
      // is fine for all three. Only the match columns are under test here.
      expect(errorsOf(res)).not.toMatch(/illegal match column/i);
    });
  });

  describe("topics", () => {
    it("accepts a guest topic identified by speaker_profile_id alone", () => {
      const res = validateOperations([
        { table: "topics", action: "insert", rows: [{ type: "question", title: "Why now?", creator_id: ATTR, podcast_id: POD, speaker_profile_id: PROFILE }] },
      ]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("accepts a podcast-level topic with neither speaker column (both NULL is legitimate)", () => {
      const res = validateOperations([
        { table: "topics", action: "insert", rows: [{ type: "question", title: "Why now?", creator_id: ATTR, podcast_id: POD, speaker_x_handle: null }] },
      ]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("allows matching by speaker_profile_id", () => {
      const res = validateOperations([{ table: "topics", action: "delete", match: { speaker_profile_id: PROFILE } }]);
      expect(res.ok).toBe(true);
    });
  });

  describe("podcast_embedded_media", () => {
    it("accepts nominee-scoped media identified by nominee_profile_id alone", () => {
      const res = validateOperations([
        {
          table: "podcast_embedded_media",
          action: "insert",
          rows: [{
            podcast_id: POD, nominee_profile_id: PROFILE, asset_url: "https://x.com/a/status/1",
            order: 0, status: "approved", asset_type: "media",
            show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
          }],
        },
      ]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("accepts speaker-scoped media with podcast_id null", () => {
      const res = validateOperations([
        {
          table: "podcast_embedded_media",
          action: "insert",
          rows: [{
            podcast_id: null, nominee_profile_id: PROFILE, asset_url: "https://x.com/a/status/1",
            order: 0, status: "approved", asset_type: "media",
            show_on_podcast: false, show_on_speaker: true, show_on_nomination: false,
          }],
        },
      ]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("accepts podcast-level media with no nominee at all", () => {
      const res = validateOperations([
        {
          table: "podcast_embedded_media",
          action: "insert",
          rows: [{
            podcast_id: POD, nominee_profile_id: null, asset_url: "https://example.com/d",
            order: 0, status: "approved", asset_type: "link",
            show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
          }],
        },
      ]);
      expect(errorsOf(res)).toBe("");
      expect(res.ok).toBe(true);
    });

    it("allows matching by nominee_profile_id", () => {
      const res = validateOperations([{ table: "podcast_embedded_media", action: "delete", match: { nominee_profile_id: PROFILE } }]);
      expect(res.ok).toBe(true);
    });
  });
});
