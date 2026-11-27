// components/admin/hub/sections/toolsRegistry.ts
// The AdminEditButton dropdown's items, as data (spec §9) — MINUS "seed" and
// "manage", which are Hub-native rail sections (SeedSection, ManageSection;
// see seedManageContext.ts) rather than pencil-driven tools. Every id still
// listed here opens a modal the pencil owns, and the hub asks it to open its
// own (`HubToolHost`). So this list is the hub's VIEW of those items, and a
// page's live source intersects it with what that page's pencil can actually
// open (`data/live.ts` → `tools()`), which is why `kinds` below must MATCH what
// `components/admin/adminEditTools.ts` can return for that kind, in both
// directions. Narrower, and the hub silently drops a tool the pencil is
// offering. Wider, and it invents one: with NO host — `/admin` → Hub and the
// prototype — the full list renders, so a kind nothing can open there announces
// "Opens X on the live page" about a control that page does not have. Pinned
// both ways by `components/admin/__tests__/AdminEditButton.toolGates.test.tsx`.
import type { HubEntityKind, HubTool } from "../types";

interface ToolDef extends HubTool { kinds: readonly HubEntityKind[] }

const ALL: readonly HubEntityKind[] = ["podcast", "speaker", "nomination"];

export const HUB_TOOLS: readonly ToolDef[] = [
  // "seed" / "manage" are NOT here: they are Hub-native rail sections
  // (SeedSection, ManageSection) rather than pencil-driven tools — see
  // seedManageContext.ts and docs/features/admin-hub/architecture.md.
  { id: "layout", label: "Customize layout", group: "content", description: "Show, hide and reorder sections.", kinds: ["nomination"] },
  { id: "embed-media", label: "Embed media", group: "content", description: "Add videos and posts to the page.", kinds: ["speaker", "nomination"] },
  { id: "deep-dive", label: "Deep dive links", group: "content", description: "Curate the further-reading links.", kinds: ["speaker", "nomination"] },
  { id: "hosts", label: "Manage hosts", group: "people", description: "Set who hosts this show.", kinds: ["nomination"] },
  { id: "sponsors", label: "Manage sponsors", group: "people", description: "Presenting sponsors and their branding.", kinds: ["nomination"] },
  { id: "replace-photo", label: "Replace photo", group: "people", description: "Swap the profile image.", kinds: ["speaker", "nomination"] },
  { id: "hosts-podcast", label: "Set hosts podcast", group: "people", description: "Link this speaker to the show they host.", kinds: ["speaker"] },
  { id: "add-votes", label: "Add votes", group: "votes", description: "Record votes on behalf of fans.", kinds: ["nomination"] },
  { id: "add-csv", label: "Add voters from CSV", group: "votes", description: "Bulk import voters.", kinds: ["podcast"] },
  { id: "add-tweet", label: "Add voters from a post", group: "votes", description: "Import the people who replied to a post.", kinds: ["podcast"] },
  { id: "bulk-create", label: "Bulk create nominations", group: "votes", description: "Create many nominations at once.", kinds: ["podcast", "speaker"] },
  { id: "toggle-pledges", label: "Enable pledges", group: "toggles", description: "Turn pledging on for this show.", kinds: ["podcast", "nomination"] },
  { id: "toggle-boost", label: "Enable boosting", group: "toggles", description: "Turn boosting on for this show.", kinds: ["podcast", "nomination"] },
];

export function toolsFor(kind: HubEntityKind): HubTool[] {
  return HUB_TOOLS.filter((t) => t.kinds.includes(kind)).map(({ kinds: _k, ...t }) => t);
}
