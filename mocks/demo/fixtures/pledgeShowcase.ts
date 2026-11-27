import type { Row } from "../store";
import { IDS, seqId } from "./ids";

/**
 * ONE NOMINATION WITH PLEDGES, so the Pledges ledger can be seen with zero backend
 * (docs/archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, Seeding).
 *
 * Sam Altman on the Lex Fridman Podcast, the only pledge-enabled demo show, so the pages the
 * demo full-flow walks (JRE, Acquired) are unchanged. 3 causes: St. Jude (4 backers), EFF (3),
 * Khan Academy (none, so it reads "Be the first"); 7 backers, 2 private; $1,425 in all. Every
 * backer also voted (nominationSignatures.ts, family 0204), the way the pledge flow requires.
 * Demo mode still cannot SAVE a pledge (pledge_saving_enabled is off); these are read-only
 * figures. Logos and photos are empty on purpose: demo mode never reaches a real host, and
 * initials on a logo plate are a designed state worth reviewing. The nomination also carries
 * Key Catalysts so the phone swipe rail can be reviewed; their links are on example.org.
 */

const POSITION = [IDS.orgStJude, IDS.orgEff, IDS.orgKhanAcademy];

const ORGS: Record<string, { name: string; ein: string; website: string; mission: string; chosenBy: string }> = {
  [IDS.orgStJude]: {
    name: "St. Jude Children's Research Hospital",
    ein: "620646012",
    website: "https://www.stjude.org",
    mission: "Finding cures. Saving children.",
    chosenBy: "dlogos",
  },
  [IDS.orgEff]: {
    name: "Electronic Frontier Foundation",
    ein: "043091431",
    website: "https://www.eff.org",
    mission: "We defend your civil liberties in a digital world.",
    chosenBy: "speaker",
  },
  [IDS.orgKhanAcademy]: {
    name: "Khan Academy",
    ein: "261544963",
    website: "https://www.khanacademy.org",
    mission: "Working to make a free, world-class education available for anyone, anywhere.",
    chosenBy: "show",
  },
};

interface Pledge {
  backer: string;
  name: string;
  cents: number;
  org: string;
  isPublic: boolean;
  at: string;
}

const PLEDGES: Pledge[] = [
  { backer: IDS.voterMaya, name: "Maya Chen", cents: 50000, org: IDS.orgStJude, isPublic: true, at: "2026-10-01T15:10:00Z" },
  { backer: IDS.voterDev, name: "Dev Patel", cents: 25000, org: IDS.orgEff, isPublic: true, at: "2026-10-02T09:40:00Z" },
  { backer: IDS.voterSofia, name: "Sofia R.", cents: 25000, org: IDS.orgStJude, isPublic: true, at: "2026-10-03T18:05:00Z" },
  { backer: IDS.voterTom, name: "Tom Becker", cents: 7500, org: IDS.orgEff, isPublic: true, at: "2026-10-04T12:20:00Z" },
  { backer: IDS.voterAisha, name: "Aisha Khan", cents: 10000, org: IDS.orgStJude, isPublic: true, at: "2026-10-05T08:55:00Z" },
  { backer: IDS.voterLiam, name: "", cents: 15000, org: IDS.orgEff, isPublic: false, at: "2026-10-05T21:30:00Z" },
  { backer: IDS.voterNina, name: "", cents: 10000, org: IDS.orgStJude, isPublic: false, at: "2026-10-06T10:15:00Z" },
];

export function isPledgeShowcase(podcastId: unknown, nomineeId: unknown): boolean {
  return podcastId === IDS.podcastLexFridman && nomineeId === IDS.profAltman;
}

/**
 * The get_nomination_page_beneficiary payload, in the RPC's own raw row shape (see
 * 20261008100000): the primary at the top level, all 3 in `beneficiaries`. The page maps it
 * with toPublicBeneficiaryList, which reads the snapshots, so a row already in the public
 * shape would reach the page with no cause name.
 */
export function pledgeShowcaseBeneficiary() {
  const beneficiaries = POSITION.map((id, index) => {
    const org = ORGS[id];
    return {
      assignment_id: seqId(1101, index + 1),
      position: index + 1,
      chosen_by: org.chosenBy,
      set_by_role: "admin",
      is_podcast_default: false,
      source: "nomination",
      organization: {
        id,
        name: org.name,
        display_name: null,
        website_url: org.website,
        display_description: org.mission,
        long_description: null,
        social_links: [],
        cause_category: null,
        ein: org.ein,
        is_active: true,
        is_501c3_verified: true,
        total_raised_cents: 0,
        total_backers_count: 0,
        image_url: null,
        backdrop_image_url: null,
      },
      organization_name_snapshot: org.name,
      organization_ein_snapshot: org.ein,
    };
  });
  return { ...beneficiaries[0], beneficiaries };
}

/** Leaderboard rows (get_nomination_pledge_leaderboard's shape): named backers only, amount descending. */
export function pledgeShowcaseBoard() {
  const founder = [...PLEDGES].sort((a, b) => a.at.localeCompare(b.at))[0];
  return PLEDGES.filter((p) => p.isPublic)
    .sort((a, b) => b.cents - a.cents || a.at.localeCompare(b.at))
    .map((p, index) => ({
      rank: index + 1,
      backer_id: p.backer,
      display_name: p.name,
      avatar_url: null,
      total_amount_cents: p.cents,
      first_pledged_at: p.at,
      is_founder: p.backer === founder.backer,
    }));
}

/** get_nomination_page_core's pledge_stats. */
export function pledgeShowcaseStats() {
  return {
    total_amount_cents: PLEDGES.reduce((sum, p) => sum + p.cents, 0),
    pledge_count: PLEDGES.length,
    unique_backers: new Set(PLEDGES.map((p) => p.backer)).size,
    private_backer_count: PLEDGES.filter((p) => !p.isPublic).length,
  };
}

/**
 * get_public_podcast_pledge_stats for a show, optionally one nominee (null = the whole show):
 * the showcase's totals, or zeros, the one row the real aggregate returns when nothing is pledged.
 */
export function pledgeShowcaseStatsFor(podcastId: unknown, nomineeId: string | null) {
  const ours = podcastId === IDS.podcastLexFridman && (nomineeId === null || nomineeId === IDS.profAltman);
  return ours ? pledgeShowcaseStats() : { total_amount_cents: 0, pledge_count: 0, unique_backers: 0, private_backer_count: 0 };
}

/** get_public_nomination_pledge_totals_by_cause, for the showcase and nothing else. */
export function pledgeShowcaseTotalsByCause(podcastId: string, nomineeId: string) {
  if (!isPledgeShowcase(podcastId, nomineeId)) return [];
  const rows = new Map<string, { total_amount_cents: number; backers: Set<string> }>();
  for (const p of PLEDGES) {
    const row = rows.get(p.org) ?? { total_amount_cents: 0, backers: new Set<string>() };
    row.total_amount_cents += p.cents;
    row.backers.add(p.backer);
    rows.set(p.org, row);
  }
  return Array.from(rows).map(([organization_id, row]) => ({
    organization_id,
    total_amount_cents: row.total_amount_cents,
    unique_backers: row.backers.size,
  }));
}

/** nomination_catalysts rows for the showcase (no photos; initials). */
export const pledgeShowcaseCatalysts: Row[] = [
  { name: "Priya Raman", descriptor: "AI safety researcher", comment: "She has asked the questions about alignment that this conversation needs." },
  { name: "Marcus Hale", descriptor: "Tech policy writer", comment: "Covers the regulation debate from both sides and reads widely." },
  { name: "Lena Ortiz", descriptor: "Open-source maintainer", comment: "A voice for the builders who use these models every day." },
  { name: "Owen Brooks", descriptor: "Science podcaster", comment: "His audience overlaps heavily with Lex's and listens to long episodes." },
  { name: "Hana Sato", descriptor: "Economist", comment: "Writes about what AI does to work, which is the part fans keep asking about." },
].map((c, index) => ({
  id: seqId(1102, index + 1),
  podcast_id: IDS.podcastLexFridman,
  nominee_profile_id: IDS.profAltman,
  catalyst_profile_id: null,
  name: c.name,
  image_url: null,
  social_url: null,
  social_links: [{ platform: "website", url: `https://example.org/${c.name.toLowerCase().replace(/\s+/g, "-")}` }],
  descriptor: c.descriptor,
  comment: c.comment,
  supported: false,
  support_proof_url: null,
  display_order: index,
  created_at: "2026-09-21T10:00:00Z",
}));

/*
 * THE SHOWCASE AS ROWS. The pledge reads are Drizzle queries now (services/pledges,
 * services/boosts), so in demo mode they read PGlite, which loads these: the three causes, the
 * nomination's assignments (positions 1-3), and the seven pledges, all `(confirmed, active)` and
 * saved, never charged. The helpers above answer the same figures for the store's remaining
 * handlers and the tests.
 */
const SHOWCASE_DAY = 86_400_000;

export const pledgeShowcaseOrganizations: Row[] = POSITION.map((id) => {
  const org = ORGS[id];
  return {
    id,
    name: org.name,
    website_url: org.website,
    display_description: org.mission,
    ein: org.ein,
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
    social_links: [],
    created_at: "2026-09-20T10:00:00Z",
    updated_at: "2026-09-20T10:00:00Z",
  };
});

export const pledgeShowcaseBeneficiaries: Row[] = POSITION.map((id, index) => ({
  id: seqId(1101, index + 1),
  podcast_id: IDS.podcastLexFridman,
  nominee_profile_id: IDS.profAltman,
  organization_id: id,
  organization_name_snapshot: ORGS[id].name,
  organization_ein_snapshot: ORGS[id].ein,
  set_by_role: "admin",
  position: index + 1,
  chosen_by: ORGS[id].chosenBy,
  created_at: "2026-09-20T10:00:00Z",
  updated_at: "2026-09-20T10:00:00Z",
}));

export const pledgeShowcasePledges: Row[] = PLEDGES.map((p, index) => {
  const fee = Math.round(p.cents * 0.05);
  return {
    id: seqId(1104, index + 1),
    podcast_id: IDS.podcastLexFridman,
    nominee_profile_id: IDS.profAltman,
    backer_id: p.backer,
    customer_name: p.name || null,
    currency: "usd",
    status: "confirmed",
    conditional_status: "active",
    is_public: p.isPublic,
    total_amount_cents: p.cents,
    send_now_amount_cents: 0,
    send_later_amount_cents: p.cents,
    split_now_percent: 0,
    split_later_percent: 100,
    fee_cents: fee,
    earmark_cents: p.cents - fee,
    recipient_organization_id: p.org,
    recipient_organization_name_snapshot: ORGS[p.org].name,
    recipient_organization_ein_snapshot: ORGS[p.org].ein,
    beneficiary_assignment_id: seqId(1101, (POSITION as readonly string[]).indexOf(p.org) + 1),
    expires_at: new Date(new Date(p.at).getTime() + 90 * SHOWCASE_DAY).toISOString(),
    created_at: p.at,
    updated_at: p.at,
  };
});
