// Build-enforced coverage: every GENERATABLE seed section (one with an `ai`
// slot, the ones the Generate step pulses through) must have its own rotating
// status messages in SECTION_STATUS_MESSAGES. Without this, a new/renamed
// section silently falls back to the generic "Generating…" pulse — which is
// exactly the drift this test prevents.
import { SECTION_STATUS_MESSAGES } from "../_presentational";
import { PODCAST_SECTIONS } from "@/components/admin/sections/registry/podcast";
import { NOMINATION_SECTIONS } from "@/components/admin/sections/registry/nomination";

const generatable = [...PODCAST_SECTIONS, ...NOMINATION_SECTIONS].filter(
  (s) => !s.disabled && !!s.ai,
);

test("every generatable seed section has its own pulsing status messages (no generic fallback)", () => {
  const missing = generatable
    .map((s) => s.id)
    .filter((id) => !(Array.isArray(SECTION_STATUS_MESSAGES[id]) && SECTION_STATUS_MESSAGES[id].length > 0));
  expect(missing).toEqual([]);
});
