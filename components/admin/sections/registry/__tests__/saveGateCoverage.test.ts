// EpisodeSearchPicker pulls in useAccessToken → Supabase client init at module
// load. Stub it so this pure-data test can import the registries without
// bootstrapping the auth stack (mirrors registry.test.ts).
jest.mock("@/components/admin/manage/setups/EpisodeSearchPicker", () => ({
  EpisodeSearchPicker: () => null,
}));

import { NOMINATION_SECTIONS } from "@/components/admin/sections/registry/nomination";
import { PODCAST_SECTIONS } from "@/components/admin/sections/registry/podcast";
import type { ManageSection } from "@/components/admin/manage/types";

// Save-gate coverage invariant.
//
// The save gate (findInvalidSections → block + sonner) only validates sections
// that declare `review.rowSchema`; a section WITHOUT one is silently skipped, so
// a row with a missing required field would sail past the gate and hit the API.
// That's exactly the "no silent failures" violation we must never reintroduce.
//
// This test makes the gap impossible to ship unnoticed: every EDITABLE section
// (one whose review exposes `addActions`, i.e. the admin can add/edit rows) MUST
// declare a `rowSchema` — UNLESS it is in the explicit, reasoned exemption list
// below. New sections are gated by default; opting out is a conscious, reviewed
// act, not an oversight.

// Sections deliberately without a rowSchema yet, each with a reason. Keep this
// list SHORT and shrinking — every entry is tracked in docs/tech-debt.md.
const GATE_EXEMPT: Record<string, string> = {
  // Comment seeding isn't built yet — the section is disabled:true. Its schema is
  // authored when the supporter-comments flow is finalised, not before.
  seed_comments: "disabled: supporter-comments seeding flow not started",
  // (The phase-7 podcast sections are now live with real rowSchemas — description,
  // categories, host_and_socials — so they are no longer exempt. The legacy
  // similar_podcasts / episode_breakdown sections were removed from the active
  // registry pending migration; see docs/tech-debt.md.)
};

const ALL_SECTIONS: ManageSection[] = [...NOMINATION_SECTIONS, ...PODCAST_SECTIONS];

describe("save-gate coverage", () => {
  // Editable = the admin can add/edit rows (addActions) or it's a single-item
  // section whose one row has editable fields. Both feed the save gate.
  const editable = ALL_SECTIONS.filter(
    (s) => (s.review?.addActions?.length ?? 0) > 0 || s.review?.singleItem,
  );

  it.each(editable.map((s) => [s.id, s] as const))(
    "editable section \"%s\" declares a rowSchema (or is explicitly exempt)",
    (id, section) => {
      if (GATE_EXEMPT[id]) {
        // Exempt sections must NOT also have a schema (would be contradictory).
        expect(section.review?.rowSchema).toBeUndefined();
        return;
      }
      expect(section.review?.rowSchema).toBeDefined();
    },
  );

  it("every exemption names a real, still-unschemaed editable section", () => {
    for (const id of Object.keys(GATE_EXEMPT)) {
      const section = ALL_SECTIONS.find((s) => s.id === id);
      expect(section).toBeDefined();
      expect(section?.review?.rowSchema).toBeUndefined();
    }
  });
});
