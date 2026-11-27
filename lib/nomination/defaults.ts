// lib/nomination/defaults.ts
//
// Back-compat surface. The canonical source is lib/nomination/sections.ts (the
// manifest). These re-exports keep existing import sites working.
export {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  defaultVisibilityFor,
} from "@/lib/nomination/sections";
