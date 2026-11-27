/**
 * THE REGISTRY PAIR, PINNED IN BOTH DIRECTIONS.
 *
 * `NOTIFICATION_TREATMENTS` decides a type's badge, glyph, subject lockup and
 * filter tab. Three of those four fail SILENTLY when a type is missing: a hole
 * where a badge should be, a bare row with no subject, and — the worst — a row
 * that is real, rendered and unreachable under the tab it belongs to, which is
 * the g144 class (a control that exists in the code and nowhere on the screen).
 *
 * The `Record<NotificationType, …>` makes the compiler refuse an incomplete
 * table. What the compiler CANNOT see is the other half: a type that is in the
 * table and missing from `LIVE_NOTIFICATION_TYPES`, or in the enum and missing
 * from both. So the list and the table are asserted against the ENUM here,
 * derived rather than transcribed — a count would have to be edited by the same
 * change that forgets the list, which is exactly the failure it exists to catch.
 */
import {
  LIVE_NOTIFICATION_TYPES,
  NotificationType,
} from "@/interfaces/notification";
import {
  NOTIFICATION_FILTERS,
  NOTIFICATION_TREATMENTS,
  UNKNOWN_TREATMENT,
  matchesTab,
  treatmentFor,
  type NotificationTab,
} from "@/components/notifications/notificationTreatments";

const LEGACY = [
  NotificationType.DLOGO_INFO,
  NotificationType.SPEAKER_ACCEPTED,
  NotificationType.SPEAKER_REJECTED,
] as const;

describe("the treatment table covers the enum", () => {
  it("has an entry for every declared type, legacy included", () => {
    for (const type of Object.values(NotificationType)) {
      expect(NOTIFICATION_TREATMENTS[type]).toBeDefined();
    }
  });

  it("has no entry for a type that is not in the enum", () => {
    const declared = new Set<string>(Object.values(NotificationType));
    for (const key of Object.keys(NOTIFICATION_TREATMENTS)) {
      expect(declared.has(key)).toBe(true);
    }
  });

  /**
   * The pair that a `Record` cannot enforce. A type added to the enum and the
   * table but not to the live list renders correctly and is invisible to every
   * test that iterates the list — including `renderCopy`'s coverage sweep.
   */
  it("keeps the live list in step with the enum", () => {
    const expectedLive = Object.values(NotificationType).filter(
      (type) => !(LEGACY as readonly NotificationType[]).includes(type),
    );
    expect([...LIVE_NOTIFICATION_TYPES].sort()).toEqual([...expectedLive].sort());
  });
});

describe("the filter tabs", () => {
  const TABS = NOTIFICATION_FILTERS.map((f) => f.key);

  it("is the approved four, in the approved order", () => {
    expect(TABS).toEqual(["all", "votes", "pledges", "boosts"]);
  });

  it("files every type under a tab that exists", () => {
    for (const type of Object.values(NotificationType)) {
      const filter = NOTIFICATION_TREATMENTS[type].filter;
      if (filter !== null) expect(TABS).toContain(filter);
    }
  });

  /**
   * MEMBERSHIP, ASSERTED AGAINST THE APPROVED SPLIT rather than against the
   * table, so the table cannot silently redefine what a tab means. Votes is the
   * two nomination rows; Pledges is the seven pledge rows; Boosts is the new one.
   */
  it("puts the right types under the right tab", () => {
    const under = (tab: NotificationTab) =>
      Object.values(NotificationType)
        .filter((type) => matchesTab(type, tab))
        .sort();

    expect(under("votes")).toEqual(
      [NotificationType.NOMINATION_SIGNED, NotificationType.NOMINATION_MILESTONE].sort(),
    );
    expect(under("pledges")).toEqual(
      [
        NotificationType.PLEDGE_AFFIRMED,
        NotificationType.PLEDGE_REVOKED,
        NotificationType.PLEDGE_RENEWED,
        NotificationType.PLEDGE_CHARGED,
        NotificationType.PLEDGE_CHARGE_FAILED,
        NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
        NotificationType.PLEDGING_CLOSED,
      ].sort(),
    );
    expect(under("boosts")).toEqual([NotificationType.BOOST_RECORDED]);
  });

  it("shows everything under All, including the rows with no tab of their own", () => {
    for (const type of Object.values(NotificationType)) {
      expect(matchesTab(type, "all")).toBe(true);
    }
    // Replies and the legacy rows are deliberately unfiled, not forgotten.
    expect(NOTIFICATION_TREATMENTS[NotificationType.EPISODE_COMMENT_REPLY].filter).toBeNull();
    for (const type of LEGACY) {
      expect(NOTIFICATION_TREATMENTS[type].filter).toBeNull();
    }
  });
});

describe("the treatments themselves", () => {
  it("keeps gold for pledge and sky for boost, the app-wide money cue", () => {
    expect(NOTIFICATION_TREATMENTS[NotificationType.PLEDGE_AFFIRMED].tone).toBe("gold");
    expect(NOTIFICATION_TREATMENTS[NotificationType.BOOST_RECORDED].tone).toBe("sky");
  });

  it("marks exactly the terminal money rows as dimmed", () => {
    const dimmed = Object.values(NotificationType)
      .filter((type) => NOTIFICATION_TREATMENTS[type].dim)
      .sort();
    expect(dimmed).toEqual(
      [NotificationType.PLEDGE_REVOKED, NotificationType.PLEDGING_CLOSED].sort(),
    );
  });

  /**
   * The reply row is the one type whose metadata cannot identify the actor
   * beyond a display name, so it wears the fan hexagon with initials. Pinned
   * because widening it needs an insert-side change, not a render change.
   */
  it("gives the reply row the actor lockup and everything else the pair", () => {
    expect(NOTIFICATION_TREATMENTS[NotificationType.EPISODE_COMMENT_REPLY].subject).toBe("actor");
    for (const type of LIVE_NOTIFICATION_TYPES) {
      if (type === NotificationType.EPISODE_COMMENT_REPLY) continue;
      expect(NOTIFICATION_TREATMENTS[type].subject).toBe("pair");
    }
    for (const type of LEGACY) {
      expect(NOTIFICATION_TREATMENTS[type].subject).toBe("none");
    }
  });

  /**
   * `notifications.type` is a bare varchar with no CHECK, so a value that is in
   * the database and not in the enum is reachable. It gets the neutral
   * treatment, never a crash and never a guessed one.
   */
  it("answers a type that is not in the enum at all", () => {
    const rogue = "SOMETHING_NEW" as NotificationType;
    expect(treatmentFor(rogue)).toBe(UNKNOWN_TREATMENT);
    expect(matchesTab(rogue, "all")).toBe(true);
    expect(matchesTab(rogue, "pledges")).toBe(false);
  });
});
