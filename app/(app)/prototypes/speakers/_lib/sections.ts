/**
 * The one registry of the page's sections (spec §3): id (= DOM id = anchor = the
 * `_components/sections/Slots.tsx` key) and nav label, in page order.
 */
export const SECTIONS = [
  { id: "conversations", nav: "Conversations" },
  { id: "intelligence", nav: "Intelligence" },
  { id: "requested", nav: "Requested" },
  { id: "topics", nav: "Topics" },
  { id: "causes", nav: "Causes" },
  { id: "fans", nav: "Fans" },
  { id: "live", nav: "Live" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];
