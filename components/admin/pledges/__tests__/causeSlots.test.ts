import type { AdminBeneficiaryAssignment } from "@/hooks/usePledges";
import { causeSlotsFor, causeTargetFromEntity } from "@/components/admin/pledges/adminPledgeModel";
import type { HubEntity } from "@/components/admin/hub/types";

const PODCAST = "11111111-1111-4111-8111-111111111111";
const NOMINEE = "22222222-2222-4222-8222-222222222222";
const OTHER_NOMINEE = "33333333-3333-4333-8333-333333333333";

const row = (overrides: Partial<AdminBeneficiaryAssignment>): AdminBeneficiaryAssignment => ({
  id: "a-1",
  podcast_id: PODCAST,
  nominee_profile_id: NOMINEE,
  organization_id: "org-1",
  organization_name_snapshot: "Books for All",
  organization_ein_snapshot: null,
  set_by: null,
  set_by_role: "admin",
  position: 1,
  chosen_by: "dlogos",
  created_at: "2026-10-01T00:00:00.000Z",
  updated_at: null,
  organization_eligible: true,
  freeze_active: false,
  committed_pledge_count: 0,
  pledging_closed: false,
  ...overrides,
});

describe("causeSlotsFor", () => {
  it("always answers three slots, in order, with the empty ones null", () => {
    const slots = causeSlotsFor([row({ id: "a-3", position: 3 })], PODCAST, NOMINEE);
    expect(slots.map((s) => s.position)).toEqual([1, 2, 3]);
    expect(slots.map((s) => s.cause?.id ?? null)).toEqual([null, null, "a-3"]);
  });

  it("keeps only the target's own rows: not another nomination's, not the show default", () => {
    const slots = causeSlotsFor(
      [
        row({ id: "mine", position: 1 }),
        row({ id: "other", position: 2, nominee_profile_id: OTHER_NOMINEE }),
        row({ id: "show", position: 3, nominee_profile_id: null }),
      ],
      PODCAST,
      NOMINEE,
    );
    expect(slots.map((s) => s.cause?.id ?? null)).toEqual(["mine", null, null]);
  });

  it("reads the show default when the target is the show itself (nominee null)", () => {
    const slots = causeSlotsFor(
      [row({ id: "mine", position: 1 }), row({ id: "show", position: 2, nominee_profile_id: null })],
      PODCAST,
      null,
    );
    expect(slots.map((s) => s.cause?.id ?? null)).toEqual([null, "show", null]);
  });

  // A database without the slots migration has no position; that row is the primary.
  it("files a row with no position in slot 1", () => {
    const slots = causeSlotsFor([row({ id: "legacy", position: null })], PODCAST, NOMINEE);
    expect(slots[0].cause?.id).toBe("legacy");
  });
});

describe("causeTargetFromEntity", () => {
  const nomination: HubEntity = {
    kind: "nomination",
    key: `${PODCAST}:${NOMINEE}`,
    name: "Ada Lovelace on The Show",
    href: "https://dlogos.xyz/podcasts/the-show/guests/ada-lovelace",
    podcast: { id: PODCAST, slug: "the-show", name: "The Show", imageUrl: null },
    speaker: { id: NOMINEE, slug: "ada-lovelace", name: "Ada Lovelace", xHandle: null, imageUrl: null },
  };

  it("keys a nomination on the podcast id and the nominee's PROFILE id", () => {
    expect(causeTargetFromEntity(nomination)).toEqual({
      podcastId: PODCAST,
      nomineeProfileId: NOMINEE,
      entity: nomination,
    });
  });

  it("keys a show on the podcast id with no nominee: the show-level default", () => {
    const show: HubEntity = {
      kind: "podcast",
      key: PODCAST,
      name: "The Show",
      href: "https://dlogos.xyz/podcasts/the-show",
      podcast: { id: PODCAST, slug: "the-show", name: "The Show", imageUrl: null },
    };
    expect(causeTargetFromEntity(show)).toEqual({ podcastId: PODCAST, nomineeProfileId: null, entity: show });
  });

  it("has no target for a speaker alone, or for a nomination missing either id", () => {
    expect(
      causeTargetFromEntity({ kind: "speaker", key: NOMINEE, name: "Ada", href: "x", speaker: nomination.speaker }),
    ).toBeNull();
    expect(causeTargetFromEntity({ ...nomination, speaker: undefined })).toBeNull();
  });
});
