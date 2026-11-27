// components/admin/__tests__/AdminEditButton.toolGates.test.tsx
//
// THE TOOL-AVAILABILITY INVARIANT (T3 review → T4).
//
// The Admin Hub's Tools section does not mount any modal: it asks the page's
// pencil to open its own, and the list of buttons it may show is
// `availableAdminTools()` (components/admin/adminEditTools.ts), published to the
// hub as `HubToolHost.available`. That list is a SECOND expression of the gates
// the dropdown items already render under, sitting ~300 lines away from them.
// Nothing made the two agree, and a disagreement in one direction is a real
// hole: a hub button for an item the pencil is HIDING opens a modal the page
// deliberately withheld — on a nomination that is the X-less-nominee Manage
// guard, whose modal edits another nominee's rows.
//
// So this renders the real component across a matrix of prop shapes, takes the
// host the component actually published, and asserts every id in it has its own
// dropdown item on screen. It is a render test rather than a source scan
// (`adminTabs.test.ts`'s shape) because the two expressions here are code, not
// markup: only evaluating them can prove they agree.
import React from "react";
import { render, screen } from "@testing-library/react";
import { AdminEditButton } from "@/components/admin/AdminEditButton";
import type { AdminToolId } from "@/components/admin/adminEditTools";
import { toolsFor } from "@/components/admin/hub/sections/toolsRegistry";
import type { HubEntityKind, HubToolHost } from "@/components/admin/hub/types";

// BulkNominationsTool (inside the pencil) votes through this Server Action; its server code stays out of jsdom.
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: null }),
}));

// Radix's portalled menu does not open under fireEvent in jsdom, so the parts
// render inline: every item's own gate still decides whether its JSX is there,
// which is exactly what this asserts. Same treatment as AdminEditButton.manage.
jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children }: { children: React.ReactNode }) => <div role="menuitem">{children}</div>,
}));

jest.mock("next/dynamic", () => ({ __esModule: true, default: () => () => null }));
jest.mock("@/components/admin/manage/ManageModal/ManageModal", () => ({ ManageModal: () => null }));
jest.mock("@/components/admin/seeding/SeedingModal", () => ({ SeedingModal: () => null }));

/**
 * The item each tool id opens, by the text the dropdown renders. A tool with no
 * entry here would silently pass, so the id list is checked against this map
 * first.
 */
const ITEM_TEXT: Record<AdminToolId, RegExp> = {
  seed: /^Seed with AI$/,
  manage: /^Manage( page)?$/,
  layout: /^Customize Layout$/,
  "embed-media": /^Embed Media$/,
  "deep-dive": /^Deep Dive Links$/,
  hosts: /^Manage Hosts$/,
  sponsors: /^Manage Sponsors$/,
  "replace-photo": /^Replace photo$/,
  "hosts-podcast": /^Set hosts podcast$/,
  "add-votes": /^Add Votes$/,
  "add-csv": /^Add Voters from CSV$/,
  "add-tweet": /^Add Voters from Tweet$/,
  "bulk-create": /^Bulk Create Nominations$/,
};

const podcast = { id: "p1", name: "Test Podcast", slug: "test-podcast", image_url: undefined };
const speaker = { x_handle: "johndoe", first_name: "John", last_name: "Doe", slug: "john-doe", image_url: undefined };
// No handle, but a profile id — the seedable identity the Seed gate takes.
const xLessSpeaker = { id: "sp-2", x_handle: "", first_name: "Jamie", last_name: "Lee", slug: "jamie-lee", image_url: undefined };
const speakerProfile = {
  id: "s1",
  x_handle: "johndoe",
  slug: "john-doe",
  first_name: "John",
  last_name: "Doe",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

/**
 * Render, and hand back the host the component published plus every label the
 * menu shows. Several items are a label ABOVE a muted sub-line, so the item's
 * own `textContent` reads "Embed MediaNomination page" — the labels are taken
 * per element instead, so a title is matched exactly and its sub-line cannot
 * swallow it.
 */
function mount(node: React.ReactElement<any>): { available: readonly string[]; labels: string[] } {
  let host: HubToolHost | null = null;
  render(React.cloneElement(node, { onToolHostReady: (h: HubToolHost | null) => { if (h) host = h; } }));
  const labels: string[] = [];
  for (const item of screen.queryAllByRole("menuitem")) {
    labels.push((item.textContent ?? "").trim());
    item.querySelectorAll("*").forEach((el) => labels.push((el.textContent ?? "").trim()));
  }
  return { available: host ? (host as HubToolHost).available : [], labels };
}

const hasItem = (labels: string[], re: RegExp) => labels.some((text) => re.test(text));

const CASES: Array<{ name: string; kind: HubEntityKind; node: React.ReactElement }> = [
  {
    kind: "nomination",
    name: "nomination, everything wired",
    node: (
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        onSeedNominationSuccess={jest.fn()}
        onLayoutEditOpen={jest.fn()}
        onManageHostsOpen={jest.fn()}
        onManageSponsorsOpen={jest.fn()}
      />
    ),
  },
  {
    // The gate this invariant exists for: Manage must be OFF and Seed ON.
    kind: "nomination",
    name: "nomination, X-less nominee",
    node: (
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={xLessSpeaker}
        onSeedNominationSuccess={jest.fn()}
      />
    ),
  },
  { kind: "nomination", name: "nomination, nothing wired", node: <AdminEditButton context="nomination" podcast={podcast} speaker={speaker} /> },
  { kind: "podcast", name: "podcast", node: <AdminEditButton context="podcast" podcast={podcast} /> },
  { kind: "speaker", name: "speaker", node: <AdminEditButton context="speaker" speakerProfile={speakerProfile} /> },
  { kind: "speaker", name: "speaker, no profile row", node: <AdminEditButton context="speaker" /> },
];

/**
 * One mount per kind with every optional CALLBACK and identity prop wired, which
 * is the most a page of that kind can offer. Anything the registry lists for the
 * kind and this does not publish is a phantom.
 *
 * The `show*` tools flags are deliberately LEFT AT THEIR CONTEXT DEFAULTS: no
 * live call site widens one (only `AdminToolsMenu` touches them, and only to
 * narrow), so forcing them on here would invent a page that does not exist and
 * would let a phantom pass — it did, on the first draft of this test.
 */
const FULLY_WIRED: Array<{ name: string; kind: HubEntityKind; node: React.ReactElement }> = [
  {
    kind: "nomination",
    name: "nomination, every callback and flag",
    node: (
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        speakerProfile={speakerProfile}
        onSeedNominationSuccess={jest.fn()}
        onSeedSuccess={jest.fn()}
        onLayoutEditOpen={jest.fn()}
        onManageHostsOpen={jest.fn()}
        onManageSponsorsOpen={jest.fn()}
      />
    ),
  },
  {
    kind: "podcast",
    name: "podcast, every callback and flag",
    node: (
      <AdminEditButton
        context="podcast"
        podcast={podcast}
        speaker={speaker}
        onLayoutEditOpen={jest.fn()}
        onManageHostsOpen={jest.fn()}
        onManageSponsorsOpen={jest.fn()}
      />
    ),
  },
  {
    kind: "speaker",
    name: "speaker, every callback and flag",
    node: (
      <AdminEditButton
        context="speaker"
        podcast={podcast}
        speaker={speaker}
        speakerProfile={speakerProfile}
        onLayoutEditOpen={jest.fn()}
        onManageHostsOpen={jest.fn()}
        onManageSponsorsOpen={jest.fn()}
      />
    ),
  },
];

describe("every tool the hub is offered has a dropdown item behind it", () => {
  it.each(CASES)("$name", ({ node }) => {
    const { available, labels } = mount(node);
    const missing = available.filter((id) => !hasItem(labels, ITEM_TEXT[id as AdminToolId]));
    expect(missing).toEqual([]);
  });

  it("names every tool id, so a new one cannot pass unchecked", () => {
    // An id with no ITEM_TEXT entry looks up `undefined` and throws above, so
    // this only has to pin the map against the union — which is the list the
    // registry and the gates both draw from.
    expect(Object.keys(ITEM_TEXT).sort()).toEqual(
      [
        "add-csv", "add-tweet", "add-votes", "bulk-create", "deep-dive", "embed-media",
        "hosts", "hosts-podcast", "layout", "manage", "replace-photo", "seed", "sponsors",
      ].sort(),
    );
  });

  // The matrix is only worth what it covers: a kind with no case would let that
  // kind's registry entries drift untouched, in either direction.
  it("exercises all three entity kinds", () => {
    const kinds: HubEntityKind[] = ["podcast", "speaker", "nomination"];
    expect(kinds.filter((k) => !CASES.some((c) => c.kind === k))).toEqual([]);
  });

  // ── The other end of the same contract: the hub's registry ────────────────
  //
  // A live page's hub INTERSECTS `toolsFor(kind)` with the host's `available`
  // (data/live.ts), so the two lists have to agree in BOTH directions and each
  // failure looks different:
  //
  //  - registry NARROWER than the gates → the hub silently drops a working
  //    control, with nothing anywhere saying why ("Replace photo" was
  //    missing from every nomination hub while sitting in its pencil).
  //  - registry WIDER → with no host at all, which is `/admin` → Hub and the
  //    prototype, `tools()` renders the FULL list, so the hub announces "Opens
  //    Add voters from CSV on the live page" for a page that has no such control.
  it.each(CASES)("$name: the registry lists every tool this pencil offers", ({ kind, node }) => {
    const { available } = mount(node);
    const listed = new Set(toolsFor(kind).map((t) => t.id));
    expect(available.filter((id) => !listed.has(id))).toEqual([]);
  });

  // The reverse, read off the FULLY-WIRED case per kind — the one mount where
  // every optional callback and flag is present, so anything the registry lists
  // and this does not offer is a tool that page can never open.
  it.each(FULLY_WIRED)("$name: the registry lists nothing this pencil cannot open", ({ kind, node }) => {
    const { available } = mount(node);
    const offered = new Set(available);
    const phantom = toolsFor(kind)
      .map((t) => t.id)
      // The two toggles are pencil-only by design and never published to a host
      // (adminEditTools leaves them out) — recorded in docs/tech-debt.md.
      .filter((id) => id !== "toggle-pledges" && id !== "toggle-boost" && !offered.has(id));
    expect(phantom).toEqual([]);
  });

  // Seed/Manage moved to Hub-native rail sections (SeedSection, ManageSection —
  // see seedManageContext.ts): the Hub no longer asks this pencil to open them,
  // so the published host never lists either id, regardless of gates. Their
  // availability rules live in seedManageContext.test.ts instead.
  it("never publishes seed/manage to the hub host — they're Hub-native now", () => {
    const { available } = mount(
      <AdminEditButton context="nomination" podcast={podcast} speaker={speaker} onSeedNominationSuccess={jest.fn()} />,
    );
    expect(available).not.toContain("seed");
    expect(available).not.toContain("manage");
  });
});
