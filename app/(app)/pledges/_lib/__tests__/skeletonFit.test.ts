import fs from "fs";
import path from "path";
import type { PledgeContract } from "@/interfaces/pledge";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import {
  CARD_BASE,
  cardExtra,
  DETAIL_DEFAULTS,
  detailParts,
  PLEDGE_SCREEN_FIT_ID,
  PLEDGE_SCREEN_FIT_ROOT,
  pledgeScreenFitVars,
  PLEDGES_FIT_ID,
  PLEDGES_FIT_ROOT,
  pledgesFitVars,
  SCREEN_DEFAULTS,
  screenParts,
} from "../skeletonFit";
import { sharedRowLines, textLines } from "@/app/_shared/lib/textLines";

const NOW = "2026-10-14T12:00:00.000Z";

/** A live conditional pledge renewed once (the measured one-pledge fan's row, without its identities). */
function pledge(overrides: Partial<PledgeContract> = {}): PledgeContract {
  return {
    id: "p1",
    podcast_id: "pod",
    podcast_name: "Dwarkesh Podcast",
    podcast_slug: "dwarkesh",
    guest_name: "Dileep George",
    nominee_profile_id: "n1",
    total_amount_cents: 1000,
    send_now_amount_cents: 0,
    send_later_amount_cents: 1000,
    fee_cents: 50,
    earmark_cents: 950,
    recipient_organization_name: "Center For Humane Technology",
    status: "confirmed",
    conditional_status: "active",
    expires_at: "2026-11-23T21:53:49.443+00:00",
    release_verified_at: null,
    renewal_count: 1,
    reaffirmation_required_at: null,
    reaffirmation_reason: null,
    retry_required: false,
    send_now_disbursed_at: null,
    send_later_disbursed_at: null,
    allowed_actions: {
      can_cancel_later: true,
      can_retry: false,
      can_refund: true,
      can_pledge_more: false,
      can_renew: false,
      can_reactivate: false,
      can_reaffirm: false,
      can_update_card: true,
    },
    ...overrides,
  } as PledgeContract;
}

const EVENTS = [
  "Backer renewed the pledge window.",
  "Backer affirmed the pledge terms.",
  "Later charge of $10 is active until Nov 23, 2026.",
  "Backer affirmed the pledge terms.",
  "Pledge contract created.",
];

const bytes = (vars: Record<string, string | number>) => fitStyleBytes(PLEDGES_FIT_ROOT, PLEDGES_FIT_ID, vars);

describe("textLines", () => {
  it("wraps word by word and never splits a word", () => {
    expect(textLines("Still waiting on the episode.", 500, { px: 12 })).toBe(1);
    expect(textLines("Still waiting on the episode. You can revoke this pledge until it is published.", 274, { px: 12 })).toBe(2);
    expect(textLines("x".repeat(80), 100, { px: 12 })).toBe(1);
  });

  it("shares a flex row in proportion to each text's width", () => {
    expect(sharedRowLines({ text: "charged only if the episode is published", type: { px: 12 } }, { text: "exp Nov 23, 2026", type: { px: 12 } }, 212)).toBe(2);
    expect(sharedRowLines({ text: "$20 now · $80 later", type: { px: 12 } }, { text: "exp Jul 29, 2026", type: { px: 12 } }, 212)).toBe(1);
  });
});

describe("the measured fans (dLogos staging test accounts, 2026-10-14, 390 / 1440)", () => {
  it("sizes a live pledge's card: the wrapped amount line and the waiting notice on a phone", () => {
    expect(CARD_BASE + cardExtra(pledge(), NOW, 0)).toBe(247);
    expect(CARD_BASE + cardExtra(pledge(), NOW, 1)).toBe(219);
  });

  it("sizes a canceled split pledge's card at the base", () => {
    const canceled = pledge({ status: "canceled", conditional_status: "canceled", send_now_amount_cents: 2000, send_later_amount_cents: 8000, total_amount_cents: 10000, expires_at: "2026-07-29T00:00:00Z" } as Partial<PledgeContract>);
    expect(cardExtra(canceled, NOW, 0)).toBe(0);
    expect(cardExtra(canceled, NOW, 1)).toBe(0);
  });

  it("sizes the detail's parts: the wrapped organization, the offer, the release box, the renewal panel, the timeline", () => {
    expect(detailParts({ pledge: pledge(), events: EVENTS }, NOW, 0)).toEqual({ amounts: 262, explanation: 32, release: 94, renewal: 94, timeline: 398 });
    expect(detailParts({ pledge: pledge(), events: EVENTS }, NOW, 1)).toEqual({ amounts: 242, explanation: 32, release: 94, renewal: 74, timeline: 378 });
  });
});

describe("pledgesFitVars", () => {
  it("swaps both skeletons for their empty notices when the fan has no pledges", () => {
    expect(pledgesFitVars([], null, NOW)).toEqual({ "--sk-g": "grid", "--sk-pe": "block", "--sk-pk": "none" });
  });

  it("draws three slots and puts the rest in one block of card heights", () => {
    const vars = pledgesFitVars(Array.from({ length: 5 }, (_, i) => pledge({ id: `p${i}` })), null, NOW);
    expect(vars["--sk-l2"]).toBe("block");
    expect(vars["--sk-l3"]).toBe("block");
    expect(vars["--sk-lr"]).toBe("block");
    expect(vars["--sk-lrd"]).toBe(2 * 219 + 16);
    expect(vars["--sk-lrm"]).toBe(2 * 247 + 16);
  });

  it("leaves the detail's defaults unset", () => {
    const vars = pledgesFitVars([pledge()], { pledge: pledge(), events: EVENTS }, NOW);
    expect(vars["--sk-drd"]).toBeUndefined();
    expect(vars["--sk-dad"]).toBeUndefined();
    expect(vars["--sk-dam"]).toBe(262);
  });

  it("stays under React's 500 B outlining threshold for the busiest fan", () => {
    const busy = pledge({
      status: "confirmed",
      conditional_status: "failed",
      send_now_amount_cents: 123456,
      send_later_amount_cents: 999999,
      total_amount_cents: 1123455,
      recipient_organization_name: "The Extraordinarily Long Named Children's Research Hospital Foundation of America",
      send_now_disbursed_at: "2026-09-09T00:00:00Z",
      send_later_disbursed_at: "2026-09-10T00:00:00Z",
      expires_at: null,
      allowed_actions: { can_cancel_later: true, can_retry: true, can_refund: true, can_pledge_more: true, can_renew: true, can_reactivate: true, can_reaffirm: true, can_update_card: true },
    } as Partial<PledgeContract>);
    const many = Array.from({ length: 40 }, (_, i) => ({ ...busy, id: `p${i}` }));
    const vars = pledgesFitVars(many, { pledge: busy, events: Array.from({ length: 30 }, () => "x ".repeat(120)) }, NOW);
    expect(bytes(vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });

  it("matches the skeleton's defaults (PledgesSkeleton.tsx)", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../_components/PledgesSkeleton.tsx"), "utf8");
    const parts = { amounts: "a", explanation: "x", release: "r", renewal: "p", timeline: "t" } as const;
    for (const [key, letter] of Object.entries(parts)) {
      const value = DETAIL_DEFAULTS[key as keyof typeof parts];
      expect(source).toContain(`[--d${letter}:var(--sk-d${letter}m,${value})] sm:[--d${letter}:var(--sk-d${letter}d,${value})]`);
    }
  });
});

describe("pledgeScreenFitVars (the per-pledge screens)", () => {
  const published = pledge({
    guest_name: "Michael Saylor",
    podcast_name: "The Joe Rogan Experience",
    recipient_organization_name: "St. Jude Children's Research Hospital",
    conditional_status: "charging",
    release_verified_at: "2026-09-09T00:00:00Z",
  } as Partial<PledgeContract>);
  const canceled = pledge({ guest_name: "Paul Graham", recipient_organization_name: "DonorsChoose", status: "canceled", conditional_status: "canceled", allowed_actions: { ...pledge().allowed_actions, can_update_card: false } } as Partial<PledgeContract>);

  it("sizes the complete screen: the blurb, the summary with its wrapped name, the outcome box (measured)", () => {
    expect(screenParts("complete", published, 0)).toEqual({ blurb: 40, summary: 222, below: 150 });
    expect(screenParts("complete", published, 1)).toEqual({ blurb: 20, summary: 142, below: 130 });
    expect(screenParts("complete", canceled, 1).below).toBe(110);
  });

  it("sizes the card screen's refusal (measured)", () => {
    expect(screenParts("update-card", canceled, 0)).toEqual({ blurb: 60, summary: 198, below: 134 });
    expect(screenParts("update-card", canceled, 1)).toEqual({ blurb: 40, summary: 142, below: 94 });
  });

  it("fits the not-found box for a pledge that is not the viewer's", () => {
    expect(pledgeScreenFitVars("complete", null)).toEqual({ "--sk-sv": "visible", "--sk-pe": "block", "--sk-pk": "none" });
  });

  it("stays under React's 500 B outlining threshold", () => {
    const vars = pledgeScreenFitVars("update-card", pledge({ guest_name: "x ".repeat(60), recipient_organization_name: "y ".repeat(80) } as Partial<PledgeContract>));
    expect(fitStyleBytes(PLEDGE_SCREEN_FIT_ROOT, PLEDGE_SCREEN_FIT_ID, vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });

  it("matches the skeleton's defaults (PledgeScreenSkeleton.tsx)", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../_components/PledgeScreenSkeleton.tsx"), "utf8");
    for (const [key, letter] of Object.entries({ summary: "s", below: "b" })) {
      const value = SCREEN_DEFAULTS[key as "summary" | "below"];
      expect(source).toContain(`[--s${letter}:var(--sk-s${letter}m,${value})] sm:[--s${letter}:var(--sk-s${letter}d,${value})]`);
    }
    for (const [screen, [m, d]] of Object.entries(SCREEN_DEFAULTS.blurb)) {
      expect(source).toContain(`[--sh:var(--sk-shm,${m})] sm:[--sh:var(--sk-shd,${d})]`);
      expect(source).toMatch(new RegExp(`"?${screen}"?: "\[--sh:var\(--sk-shm,${m}\)\]`));
    }
  });
});

describe("PLEDGES_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each([PLEDGES_FIT_ID])("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(PLEDGES_FIT_ROOT, id, "beside-ancestor")).toEqual({ waiting: false, inPlace: true });
  });
});

describe("PLEDGE_SCREEN_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each([PLEDGE_SCREEN_FIT_ID])("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(PLEDGE_SCREEN_FIT_ROOT, id, "before")).toEqual({ waiting: false, inPlace: true });
  });
});
