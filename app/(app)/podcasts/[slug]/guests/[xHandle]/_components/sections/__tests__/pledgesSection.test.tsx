import React from "react";
import { render, screen } from "@testing-library/react";

// Records what each photo was asked for, so a test can see which go through the optimizer.
jest.mock("@/app/_shared/primitives/AvatarPhoto", () => ({
  AvatarPhoto: (props: { src: string; unoptimized?: boolean }) => (
    <span data-photo={props.src} data-unoptimized={props.unoptimized ? "true" : "false"} />
  ),
}));

import { PledgesSection } from "../PledgesSection";
import { EmptyBoardActivity } from "../pledges/LatestPledges";
import type { NominationLiveModel } from "../../../_lib/liveModel";

const org = (id: string, name: string, position: number, extra: Record<string, unknown> = {}) => ({
  organization: { id, name, ein: "620646012", website_url: "https://x.test", display_description: `${name} mission.`, ...extra },
  assignment_id: null,
  set_by_role: "admin" as const,
  position,
  chosen_by: "dlogos" as const,
});
const causes = [
  org("a", "St. Jude Children's Research Hospital", 1),
  org("b", "Electronic Frontier Foundation", 2),
  org("c", "Khan Academy", 3, { ein: null, display_description: "" }),
];
const entry = (rank: number, name: string, cents: number, at: string) => ({
  rank, backer_id: `p${rank}`, display_name: name, avatar_url: null, total_amount_cents: cents, first_pledged_at: at, is_founder: rank === 1,
});

function model(over: { causes?: typeof causes; totals?: unknown; pledgingFails?: boolean } = {}) {
  const list = over.causes ?? causes;
  return {
    pledgeReady: true,
    nomineeName: "Michael Saylor",
    podcastName: "The Joe Rogan Experience",
    pagePath: "/podcasts/jre/guests/michael-saylor",
    flowCtx: { flowHrefs: { pledge: "/nominate/pledge?entry=pledge&podcast=jre&guest=michael-saylor&back=%2Fpodcasts%2Fjre%2Fguests%2Fmichael-saylor" } },
    searchParams: {},
    titleFor: () => null,
    subtitleFor: () => null,
    core: {},
    data: {
      // The live pledge totals (`createLiveData`'s tally).
      tally: async () => ({ signatureCount: 0, pledgeStats: { total_amount_cents: "142500", pledge_count: "7", unique_backers: "7", private_backer_count: "2" } }),
      pledging: async () =>
        over.pledgingFails
          ? null
          : { board: [entry(1, "Maya Chen", 50000, "2026-10-01T10:00:00Z"), entry(2, "Dev Patel", 25000, "2026-10-03T10:00:00Z")] },
      beneficiary: async () => (list.length ? { ...list[0], beneficiaries: list } : null),
      pledgeTotalsByCause: async () =>
        "totals" in over ? over.totals : { a: { cents: 95000, backers: 4 }, b: { cents: 47500, backers: 3 } },
      comments: async () => ({ signatures: [] }),
      sections: async () => ({ signatures: [] }),
    },
  } as unknown as NominationLiveModel;
}

it("drops the floating milestone and states each cause's own total", async () => {
  render((await PledgesSection({ model: model() }))!);
  expect(screen.queryByText(/Next milestone/)).toBeNull();
  expect(screen.queryByText(/to go/)).toBeNull();
  expect(screen.getByRole("button", { name: /St\. Jude.*\$950/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Electronic Frontier Foundation.*\$475/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Khan Academy.*Be the first/ })).toBeTruthy();
  expect(screen.getByText("Backers can pledge money to one of 3 causes to show their support for this dialogue.")).toBeTruthy();
});

it("lists the latest pledges newest first", async () => {
  const { container } = render((await PledgesSection({ model: model() }))!);
  const rows = Array.from(container.querySelectorAll("[data-activity-row]")).map((li) => li.textContent);
  expect(rows[0]).toContain("Dev Patel");
  expect(rows[1]).toContain("Maya Chen");
});

it("never says Be the first when the per-cause read failed", async () => {
  render((await PledgesSection({ model: model({ totals: null }) }))!);
  expect(screen.queryByText("Be the first")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("never says Be the first when backers exist but no listed cause holds their money", async () => {
  render((await PledgesSection({ model: model({ totals: {} }) }))!);
  expect(screen.queryByText("Be the first")).toBeNull();
  expect(screen.queryByText("No pledges to this cause yet.")).toBeNull();
});

it("shows no cause amounts when the pledge read failed", async () => {
  render((await PledgesSection({ model: model({ pledgingFails: true }) }))!);
  expect(screen.queryByText("Be the first")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("shows one cause with no amount, no line and no rotation", async () => {
  const { container } = render((await PledgesSection({ model: model({ causes: causes.slice(0, 1) }) }))!);
  expect(container.querySelector("[data-ledger-fill]")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("keeps every line of an open cause, so the rotation never changes its height", async () => {
  const { container } = render((await PledgesSection({ model: model() }))!);
  // Khan Academy has no EIN and no mission: its detail must still carry every line.
  const khan = Array.from(container.querySelectorAll("[data-ledger-row]"))[2];
  expect(khan.querySelectorAll("[data-cause-line]")).toHaveLength(4);
});

it("wears the gold with its glow on the section's button", async () => {
  render((await PledgesSection({ model: model() }))!);
  const cta = screen.getByRole("link", { name: /^Pledge$/ });
  expect(cta.className).toContain("pledge-gold-glow");
  // A link into the flow's pledge step (no click handler): the shell's pending bar shows on the tap.
  expect(cta.getAttribute("href")).toMatch(/^\/nominate\/pledge\?/);
});

it("before the first pledge, lists the newest public votes and comments, 3 at most", async () => {
  const empty = {
    data: {
      comments: async () => ({
        signatures: [
          { id: "s1", is_public: true, comment: "Make it happen", display_name: "Maya Chen", created_at: "2026-10-05T10:00:00Z" },
          { id: "s2", is_public: false, comment: "Private", display_name: "Hidden", created_at: "2026-10-06T10:00:00Z" },
        ],
      }),
      sections: async () => ({
        signatures: [
          { id: "s1", is_public: true, display_name: "Maya Chen", created_at: "2026-10-05T10:00:00Z" },
          { id: "s3", is_public: true, display_name: "Dev Patel", created_at: "2026-10-04T10:00:00Z" },
          { id: "s4", is_public: true, display_name: "Tom Becker", created_at: "2026-10-03T10:00:00Z" },
          { id: "s5", is_public: true, display_name: "Aisha Khan", created_at: "2026-10-01T10:00:00Z" },
        ],
      }),
    },
  } as unknown as NominationLiveModel;
  const { container } = render((await EmptyBoardActivity({ model: empty }))!);
  const rows = Array.from(container.querySelectorAll("[data-activity-row]")).map((li) => li.textContent ?? "");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain("Maya Chen");
  expect(rows[0]).toContain("Make it happen");
  expect(rows[1]).toContain("Dev Patel voted");
  expect(rows.join(" ")).not.toContain("Hidden");
});

/*
 * The cause logo is the last image the page asks for, so under the Vercel Firewall's
 * limit on /_next/image (50 per 10 s then; 200 since 2026-11-05) it drew the 429, and AvatarPhoto
 * drops it for the initials (prod, Center for AI Safety on Dario x All-In, 2026-10-12).
 * It is a few KB and already goes through our image proxy, so it skips the optimizer.
 */
it("serves cause logos without the image optimizer", async () => {
  const withLogo = [
    org("a", "Center for AI Safety", 1, {
      image_url: "https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_24,h_24,dpr_2/profile_pics/x",
    }),
  ];
  const { container } = render((await PledgesSection({ model: model({ causes: withLogo }) }))!);
  const logos = Array.from(container.querySelectorAll("[data-photo*='everydotorg']"));
  expect(logos.length).toBeGreaterThan(0);
  for (const logo of logos) expect(logo.getAttribute("data-unoptimized")).toBe("true");
});

it("shows a cause's mission without markdown syntax", async () => {
  const marked = [
    org("a", "Center for AI Safety", 1, {
      display_description: "The **Center for AI Safety** (CAIS) works on [AI risk](https://safe.ai).",
    }),
  ];
  render((await PledgesSection({ model: model({ causes: marked }) }))!);
  expect(screen.getByText("The Center for AI Safety (CAIS) works on AI risk.")).toBeInTheDocument();
  expect(screen.queryByText(/\*\*/)).toBeNull();
});
