/**
 * R9. `renderCopy` is the ONLY type-keyed dispatch in the notification surface —
 * it decides the title AND whether the row is clickable — and it had no test at
 * all, which is how the gap it closes survived: an if-chain with a fall-through
 * returning `{title: n.message ?? "Notification", href: null}`, every writer
 * setting `message: null`, and `tsc` reporting nothing for a missing branch. A
 * half-added type rendered a dead row reading "Notification".
 *
 * The compile-time half is now a `switch` with a `never` guard. This file is the
 * runtime half, and the two catch different things: the `never` guard cannot fire
 * for a `type` value that exists in the database but not in the enum, because
 * `notifications.type` is a bare varchar with no CHECK.
 */
import { NotificationType, LIVE_NOTIFICATION_TYPES, Severity } from "@/interfaces/notification";
import type { NotificationRow } from "@/interfaces/notification";
import { renderCopy } from "@/components/notifications/notificationCopy";
import {
  PLEDGE_DEEP_LINK_PARAM,
  pledgeDeepLinkHref,
} from "@/components/pledges/deepLink";

/** The pledge id every pledge fixture below carries. */
const PLEDGE_ID = "44444444-4444-4444-8444-444444444444";

const FALLTHROUGH_TITLE = "Notification";

/** Valid metadata per live type, so the test exercises the real branch. */
const METADATA: Record<string, Record<string, unknown>> = {
  [NotificationType.NOMINATION_SIGNED]: {
    podcast_id: "p1",
    podcast_slug: "the-test-show",
    podcast_name: "The Test Show",
    x_handle: "testguest",
    guest_name: "Test Guest",
  },
  [NotificationType.NOMINATION_MILESTONE]: {
    podcast_id: "p1",
    podcast_slug: "the-test-show",
    podcast_name: "The Test Show",
    x_handle: "testguest",
    guest_name: "Test Guest",
    threshold: 100,
    signature_count: 101,
  },
  [NotificationType.EPISODE_COMMENT_REPLY]: {
    podcast_slug: "the-test-show",
    episode_slug: "episode-1",
    episode_title: "Episode 1",
    replier_name: "Ada",
    comment_excerpt: "a comment",
  },
  [NotificationType.PLEDGE_AFFIRMED]: {
    pledge_id: "44444444-4444-4444-8444-444444444444",
    podcast_id: "p1",
    podcast_slug: "the-test-show",
    podcast_name: "The Test Show",
    nominee_name: "Test Guest",
    total_amount_cents: 2500,
  },
  [NotificationType.PLEDGE_REVOKED]: {
    pledge_id: "44444444-4444-4444-8444-444444444444",
    podcast_id: "p1",
    podcast_slug: "the-test-show",
    podcast_name: "The Test Show",
    nominee_name: "Test Guest",
    total_amount_cents: 2500,
  },
  /**
   * P4's five lifecycle types, and OMITTING THEM HERE WAS A REAL HOLE rather than an oversight of
   * tidiness. `row(type)` falls back to `METADATA[type]`, so a type with no entry renders through
   * the `if (!meta)` DEGRADED branch — which meant the whole P4 block below, including the
   * card-never-failed guard, was asserting against copy that is not the copy a fan sees. A
   * deliberate mutation putting "Your card was declined and failed" into the real branch passed 38
   * tests. One metadata shape serves all five, exactly as the writer does.
   */
  /**
   * The boost row, whose metadata the PRODUCER writes rather than a trigger — so
   * unlike the nomination types it carries the nominee's profile id and slug,
   * and unlike the pledge types it needs no join to draw a face or a link.
   */
  [NotificationType.BOOST_RECORDED]: {
    boost_id: "55555555-5555-4555-8555-555555555555",
    podcast_id: "p1",
    podcast_slug: "the-test-show",
    podcast_name: "The Test Show",
    nominee_name: "Test Guest",
    nominee_profile_id: "99999999-9999-4999-8999-999999999999",
    nominee_slug: "test-guest-abc123",
    total_amount_cents: 1500,
  },
  ...Object.fromEntries(
    [
      NotificationType.PLEDGE_RENEWED,
      NotificationType.PLEDGE_CHARGED,
      NotificationType.PLEDGE_CHARGE_FAILED,
      NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
      NotificationType.PLEDGING_CLOSED,
    ].map((type) => [
      type,
      {
        pledge_id: "44444444-4444-4444-8444-444444444444",
        podcast_id: "p1",
        podcast_slug: "the-test-show",
        podcast_name: "The Test Show",
        nominee_name: "Test Guest",
        total_amount_cents: 2500,
      },
    ])
  ),
};

function row(type: NotificationType, metadata: unknown = METADATA[type]): NotificationRow {
  return {
    id: 1,
    type,
    severity: Severity.Low,
    // Null on every real writer. A branch that leans on `message` is therefore a
    // branch that renders nothing, which is what the fall-through did.
    message: null,
    metadata: metadata as NotificationRow["metadata"],
    read: false,
    read_at: null,
    created_at: "2026-08-12T00:00:00.000Z",
  };
}

describe("renderCopy — no live type falls through", () => {
  it.each(LIVE_NOTIFICATION_TYPES)("%s renders a real title and a real href", (type) => {
    const copy = renderCopy(row(type));

    expect(copy.title).not.toBe(FALLTHROUGH_TITLE);
    expect(copy.title.length).toBeGreaterThan(0);
    expect(copy.href).not.toBeNull();
  });

  /**
   * GUARDS THE GUARD: if someone adds a type to the enum and not to
   * `LIVE_NOTIFICATION_TYPES`, the `it.each` above passes by not running.
   *
   * DERIVED FROM THE ENUM rather than asserting a count, which is a P4 restatement of the same
   * intent. The count version said `toHaveLength(5)` and had to be edited by every phase that adds
   * a type — so it would have been edited by the same change that forgot the list, which is
   * exactly the failure it exists to catch. Now the only maintained thing is the LEGACY list,
   * which by definition never grows: anything else in the enum must be live.
   */
  it("covers every live type (the list itself cannot silently shrink)", () => {
    const LEGACY = [
      NotificationType.DLOGO_INFO,
      NotificationType.SPEAKER_ACCEPTED,
      NotificationType.SPEAKER_REJECTED,
    ] as const;

    const expectedLive = Object.values(NotificationType).filter(
      (type) => !(LEGACY as readonly NotificationType[]).includes(type)
    );

    expect([...LIVE_NOTIFICATION_TYPES].sort()).toEqual([...expectedLive].sort());

    /**
     * AND EVERY LIVE TYPE HAS METADATA HERE. Without this, a new type silently renders through the
     * degraded branch in every test above, which is exactly what happened to P4's five: the
     * assertions ran, passed, and were measuring copy no fan sees.
     */
    for (const type of LIVE_NOTIFICATION_TYPES) {
      expect(METADATA[type]).toBeDefined();
    }
    // And the list is not empty by accident, which would make the sweep above vacuous.
    expect(LIVE_NOTIFICATION_TYPES.length).toBeGreaterThanOrEqual(5);
  });

  it("degrades to a stated sentence, never the fall-through, when metadata is missing", () => {
    // A row whose metadata never arrived is a real shape: the column is nullable
    // and defaults to '{}'. Every branch answers it with words rather than
    // dropping to "Notification".
    for (const type of LIVE_NOTIFICATION_TYPES) {
      const copy = renderCopy(row(type, null));
      expect(copy.title).not.toBe(FALLTHROUGH_TITLE);
    }
  });
});

describe("renderCopy — the pledge branches state the mechanism", () => {
  it("names the amount and says nothing is charged yet on affirmation", () => {
    const copy = renderCopy(row(NotificationType.PLEDGE_AFFIRMED));

    // `formatCents` is the DISPLAY formatter the dashboard and the admin queues
    // already use, so a round amount reads "$25" here as it does there. The
    // consent preimage uses `formatConsentMoney` instead and must keep doing so.
    expect(copy.title).toContain("$25");
    expect(copy.title).toContain("Test Guest on The Test Show");
    // R1/D10: at P3 charging is dark. A dollar figure with no condition beside it
    // reads as money already moved.
    expect(copy.title).toMatch(/nothing is charged until the episode is published/i);
  });

  it("says nothing was charged on revocation", () => {
    const copy = renderCopy(row(NotificationType.PLEDGE_REVOKED));

    expect(copy.title).toMatch(/revoked/i);
    expect(copy.title).toMatch(/nothing was charged/i);
  });

  it("renders cents when the amount has them", () => {
    const copy = renderCopy(
      row(NotificationType.PLEDGE_AFFIRMED, {
        ...METADATA[NotificationType.PLEDGE_AFFIRMED],
        total_amount_cents: 2375,
      })
    );
    expect(copy.title).toContain("$23.75");
  });

  it("deep-links to the pledge so the dashboard opens on the right one", () => {
    const copy = renderCopy(row(NotificationType.PLEDGE_AFFIRMED));

    // Asserted THROUGH the shared helper, not against the literal "?pledge=".
    // A literal here would survive a genuine half-rename: rename the constant,
    // leave the producer hardcoding the old value, and both suites stay green
    // while the link stops matching what the dashboard reads.
    expect(copy.href).toBe(pledgeDeepLinkHref(PLEDGE_ID));
    expect(copy.href).toContain(`${PLEDGE_DEEP_LINK_PARAM}=`);
  });

  it("still links to the dashboard when metadata is missing", () => {
    // No pledge id to deep-link with, but /pledges is still the right place, and
    // an unclickable money notification is worse than a general one.
    expect(renderCopy(row(NotificationType.PLEDGE_AFFIRMED, null)).href).toBe("/pledges");
    expect(renderCopy(row(NotificationType.PLEDGE_REVOKED, null)).href).toBe("/pledges");
  });

  it("falls back to the show when the nominee has no name", () => {
    const copy = renderCopy(
      row(NotificationType.PLEDGE_AFFIRMED, {
        ...METADATA[NotificationType.PLEDGE_AFFIRMED],
        nominee_name: null,
      })
    );
    expect(copy.title).toContain("The Test Show");
    expect(copy.title).not.toContain("null");
  });

  it("carries no em dash and no exclamation mark (d7)", () => {
    // The register applies to a notification title exactly as it does to a page.
    for (const type of [NotificationType.PLEDGE_AFFIRMED, NotificationType.PLEDGE_REVOKED]) {
      const { title } = renderCopy(row(type));
      expect(title).not.toContain("—");
      expect(title).not.toContain("!");
    }
  });
});

describe("renderCopy — the states that are allowed to fall through", () => {
  it("renders legacy types from their stored message", () => {
    // Nothing has written these since v1. They get explicit branches so the
    // switch is exhaustive, not because a row is expected.
    const legacy = { ...row(NotificationType.DLOGO_INFO), message: "An old announcement." };
    expect(renderCopy(legacy).title).toBe("An old announcement.");
    expect(renderCopy(legacy).href).toBeNull();
  });

  it("does not invent copy for a type that is not in the enum at all", () => {
    // `notifications.type` is a bare varchar with no CHECK, so this row can exist.
    // The `never` guard cannot see it; only the runtime default catches it, and
    // the honest answer is the generic label rather than a guessed one.
    const unknown = { ...row(NotificationType.NOMINATION_SIGNED), type: "SOMETHING_NEW" as NotificationType };
    expect(renderCopy(unknown).title).toBe(FALLTHROUGH_TITLE);
    expect(renderCopy(unknown).href).toBeNull();
  });
});

/**
 * THE PLEDGE LIFECYCLE ROWS (P4), and the rules they must not break.
 *
 * These titles are the shortest money copy in the product, which is exactly why they need guarding:
 * a sentence that fits in a dropdown is the easiest place to lose a qualifier. The mutation that
 * motivated this block passed 606 tests with "Your card was declined and failed" as a title.
 */
describe("the P4 pledge notifications", () => {
  const LIFECYCLE = [
    NotificationType.PLEDGE_RENEWED,
    NotificationType.PLEDGE_CHARGED,
    NotificationType.PLEDGE_CHARGE_FAILED,
    NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
    NotificationType.PLEDGING_CLOSED,
  ] as const;

  /**
   * R3's RULE, GUARDED. No pre-flight check on a saved card exists (the 50c minimum bars a probe
   * charge and a SetupIntent exposes no off-session signal), so a row claiming the card FAILED
   * asserts something nobody has checked. The re-affirmation row is the one at risk, because a
   * card-brand change is what triggers it and "your card stopped working" is the obvious shorthand.
   */
  it("never claims a card failed on the re-affirmation row", () => {
    const copy = renderCopy(row(NotificationType.PLEDGE_REAFFIRMATION_REQUIRED));
    const title = copy.title.toLowerCase();

    for (const claim of [
      "card failed",
      "card was declined",
      "declined",
      "card has expired",
      "card expired",
      "invalid card",
      "problem with your card",
      "stopped working",
    ]) {
      expect(title).not.toContain(claim);
    }
    // It says what is NEEDED instead.
    expect(title).toMatch(/confirm/i);
  });

  /** And the same claim must not appear on the row for a metadata-less re-affirmation. */
  it("keeps that rule in the degraded branch too", () => {
    const copy = renderCopy(row(NotificationType.PLEDGE_REAFFIRMATION_REQUIRED, null));
    expect(copy.title.toLowerCase()).not.toMatch(/declined|failed|expired|stopped working/);
  });

  /**
   * EVERY LIFECYCLE ROW STATES WHAT HAPPENED TO THE CARD, because that is the question a money
   * notification raises and the one a fan opens a support thread about. Only the charged row may
   * assert a charge; the other four must say nothing was charged or ask for something.
   */
  it.each(LIFECYCLE.filter((t) => t !== NotificationType.PLEDGE_CHARGED))(
    "%s says nothing was charged, or asks for an action",
    (type) => {
      const title = renderCopy(row(type)).title;
      expect(title).toMatch(/nothing is charged|nothing was charged|confirm|extend/i);
    }
  );

  /** The charged row is the one that may say so, and it still must not claim a remittance. */
  it("lets the charged row assert the charge, but not a transfer to the charity", () => {
    const title = renderCopy(row(NotificationType.PLEDGE_CHARGED)).title.toLowerCase();
    expect(title).toMatch(/charged/);
    for (const claim of ["released", "sent to", "donated", "received by"]) {
      expect(title).not.toContain(claim);
    }
  });

  /** d7 on the shortest copy in the product. */
  it.each(LIFECYCLE)("%s keeps the register", (type) => {
    const title = renderCopy(row(type)).title;
    expect(title).not.toMatch(/—/);
    expect(title).not.toMatch(/!/);
    expect(title).not.toMatch(/%/);
  });

  /** Every one of them lands somewhere a fan can act, which is what makes the row worth writing. */
  it.each(LIFECYCLE)("%s resolves to a real href", (type) => {
    expect(renderCopy(row(type)).href).not.toBeNull();
  });
});

/**
 * THE RICH ROW'S CONTRACT (2026-08-19).
 *
 * `renderCopy` grew parts — a lead line, a mechanism line, a rail figure, an
 * inline action — and `title` became DERIVED from the first two rather than
 * authored beside them. That direction is the whole safety property: a second
 * authored sentence is exactly the shape of the bug the vocabulary sweep had to
 * fix by grep, when three surfaces had each transcribed the charge condition and
 * all three were still wrong after the ruling.
 */
describe("renderCopy — the parts and the sentence they add up to", () => {
  it.each(LIVE_NOTIFICATION_TYPES)("%s derives its title from lead and detail", (type) => {
    const copy = renderCopy(row(type));
    expect(copy.title).toBe([copy.lead, copy.detail].filter(Boolean).join(" "));
    expect(copy.lead.length).toBeGreaterThan(0);
  });

  it("keeps the derivation in the degraded branch too", () => {
    for (const type of LIVE_NOTIFICATION_TYPES) {
      const copy = renderCopy(row(type, null));
      expect(copy.title).toBe([copy.lead, copy.detail].filter(Boolean).join(" "));
    }
  });

  /**
   * WIDENED PAST THE PLEDGE BLOCK, which is why the milestone row shipped with an
   * exclamation mark and kept it: the d7 assertion lived inside
   * `describe("renderCopy — the pledge branches…")` and never saw that branch.
   *
   * `detail` is swept for every type EXCEPT the reply, whose detail is the quoted
   * parent comment. That is a fan's own words; the register governs what we write.
   */
  it.each(LIVE_NOTIFICATION_TYPES)("%s keeps the register in every authored line", (type) => {
    const copy = renderCopy(row(type));
    const authored =
      type === NotificationType.EPISODE_COMMENT_REPLY
        ? [copy.lead]
        : [copy.lead, copy.detail ?? ""];

    for (const line of authored) {
      expect(line).not.toContain("—");
      expect(line).not.toContain("!");
    }
  });

  it("puts the amount on the rail for every money row, from the metadata's own snapshot", () => {
    const MONEY: Array<[NotificationType, number]> = [
      [NotificationType.PLEDGE_AFFIRMED, 2500],
      [NotificationType.PLEDGE_REVOKED, 2500],
      [NotificationType.PLEDGE_RENEWED, 2500],
      [NotificationType.PLEDGE_CHARGED, 2500],
      [NotificationType.PLEDGE_CHARGE_FAILED, 2500],
      [NotificationType.PLEDGE_REAFFIRMATION_REQUIRED, 2500],
      [NotificationType.PLEDGING_CLOSED, 2500],
      [NotificationType.BOOST_RECORDED, 1500],
    ];
    for (const [type, cents] of MONEY) {
      expect(renderCopy(row(type)).amount?.cents).toBe(cents);
    }
  });

  /**
   * The two terminal rows strike their figure. It is a PRESENTATION flag and the
   * sentence must still carry the fact in words, which is asserted here as well:
   * a struck number a screen reader never sees would otherwise be the only place
   * "this no longer stands" is stated.
   */
  it.each([NotificationType.PLEDGE_REVOKED, NotificationType.PLEDGING_CLOSED])(
    "%s strikes the figure and still says it in words",
    (type) => {
      const copy = renderCopy(row(type));
      expect(copy.amount?.tone).toBe("muted-struck");
      expect(copy.title).toMatch(/nothing was charged/i);
    },
  );

  it("carries the inline action only on the two rows that name a task", () => {
    const withAction = LIVE_NOTIFICATION_TYPES.filter((t) => renderCopy(row(t)).action !== null);
    expect(withAction.sort()).toEqual(
      [
        NotificationType.PLEDGE_CHARGE_FAILED,
        NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
      ].sort(),
    );
  });

  /**
   * LOAD-BEARING FOR THE ROW'S MARKUP. The action renders as a `span`, not a
   * second link, precisely because it goes where the row already goes — a nested
   * anchor is invalid HTML and browsers repair it by closing the outer one
   * early. If these two hrefs ever diverge, that span becomes a lie and the row
   * needs restructuring, so the equality is pinned rather than assumed.
   */
  it("points an action at the same place the row goes", () => {
    for (const type of [
      NotificationType.PLEDGE_CHARGE_FAILED,
      NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
    ]) {
      const copy = renderCopy(row(type));
      expect(copy.action?.href).toBe(copy.href);
    }
  });

  it("emphasises a name that is actually in the lead, so the row can bold it", () => {
    for (const type of LIVE_NOTIFICATION_TYPES) {
      const copy = renderCopy(row(type));
      if (copy.emphasis) expect(copy.lead).toContain(copy.emphasis);
    }
  });
});

/**
 * THE @null BUG, WHICH THIS ROUND KILLS IN RENDERING.
 *
 * `nomination_signatures.x_handle` is nullable since X-less nominees landed, and
 * the notification trigger still resolves the nominee BY handle — so an X-less
 * nominee writes `x_handle: null, guest_name: null` and the old fallback rendered
 * the literal "@null" over a link to `/podcasts/<slug>/guests/null`.
 *
 * Fixing it at the source means changing the trigger, which this round does not
 * do. Fixing it here means the row is honest whatever the trigger writes, which
 * is the stronger guarantee: it also covers every row ALREADY in the table.
 */
describe("renderCopy — an unresolvable nominee never becomes a name or a link", () => {
  const X_LESS = { podcast_id: "p1", podcast_slug: "the-test-show", podcast_name: "The Test Show" };

  it.each([
    ["a real null", null],
    ["the string 'null', which is what some JSON writes produce", "null"],
    ["the string 'undefined'", "undefined"],
    ["an empty handle", ""],
  ])("says the show instead, and links it, when the handle is %s", (_label, handle) => {
    const copy = renderCopy(
      row(NotificationType.NOMINATION_SIGNED, { ...X_LESS, x_handle: handle, guest_name: null }),
    );
    expect(copy.title).not.toContain("null");
    expect(copy.title).toContain("The Test Show");
    expect(copy.emphasis).toBeNull();
    /**
     * THE HREF, ASSERTED IN THE SAME CASE. Splitting the two let a mutation
     * through: a guard that only caught a REAL null still produced
     * `/guests/null` for the STRING "null", and the title assertion above passed
     * because the label is guarded separately.
     */
    expect(copy.href).toBe("/podcasts/the-test-show");
  });

  it("links the show rather than a guest that cannot be addressed", () => {
    const copy = renderCopy(
      row(NotificationType.NOMINATION_SIGNED, { ...X_LESS, x_handle: null, guest_name: null }),
    );
    expect(copy.href).toBe("/podcasts/the-test-show");
  });

  it("keeps the milestone row true when the nominee cannot be named", () => {
    const copy = renderCopy(
      row(NotificationType.NOMINATION_MILESTONE, {
        ...X_LESS,
        x_handle: null,
        guest_name: null,
        threshold: 20,
        signature_count: 21,
      }),
    );
    expect(copy.title).not.toContain("null");
    expect(copy.title).toContain("20 votes");
    expect(copy.href).toBe("/podcasts/the-test-show");
  });

  /**
   * THE RULE, SWEPT. Not one href this function can return may contain "null" —
   * that string in a URL is always a bug, never a slug.
   */
  it.each(LIVE_NOTIFICATION_TYPES)("%s never builds an href containing null", (type) => {
    const shapes = [
      METADATA[type],
      null,
      { ...METADATA[type], x_handle: null, nominee_slug: null },
      // The string forms a JSON metadata write actually produces. Omitting these
      // is what let a real mutation through.
      { ...METADATA[type], x_handle: "null", nominee_slug: "null" },
      { ...METADATA[type], x_handle: "undefined", nominee_slug: null },
    ];
    for (const meta of shapes) {
      const href = renderCopy(row(type, meta)).href;
      if (href) expect(href).not.toContain("null");
    }
  });

  it("prefers the canonical profile slug from enrichment over the legacy handle", () => {
    const copy = renderCopy(row(NotificationType.NOMINATION_SIGNED), {
      nominee_slug: "test-guest-abc123",
      nominee_image: null,
      podcast_image: null,
    });
    expect(copy.href).toBe("/podcasts/the-test-show/guests/test-guest-abc123");
  });

  /** Enrichment only ever IMPROVES a link. Without it the handle still works. */
  it("resolves without enrichment at all", () => {
    expect(renderCopy(row(NotificationType.NOMINATION_SIGNED)).href).toBe(
      "/podcasts/the-test-show/guests/testguest",
    );
  });
});

/**
 * THE BOOST ROW — the first notification boosts have ever produced, and the
 * opposite of every pledge row above: the money moved today, with no condition.
 */
describe("the boost notification", () => {
  it("names the act and the subject", () => {
    const copy = renderCopy(row(NotificationType.BOOST_RECORDED));
    expect(copy.lead).toBe("You boosted Test Guest on The Test Show.");
    expect(copy.emphasis).toBe("Test Guest");
  });

  it("says the money was charged today, and never borrows the pledge condition", () => {
    const copy = renderCopy(row(NotificationType.BOOST_RECORDED));
    expect(copy.detail).toMatch(/charged today/i);
    // A boost has no episode condition. Saying it would be false about this money.
    expect(copy.title.toLowerCase()).not.toMatch(/nothing is charged|until the episode/);
  });

  it("lands on the nomination it promoted, since a boost has no dashboard", () => {
    expect(renderCopy(row(NotificationType.BOOST_RECORDED)).href).toBe(
      "/podcasts/the-test-show/guests/test-guest-abc123",
    );
  });

  it("degrades to the show when the producer could not resolve a slug", () => {
    const copy = renderCopy(
      row(NotificationType.BOOST_RECORDED, {
        ...METADATA[NotificationType.BOOST_RECORDED],
        nominee_slug: null,
      }),
    );
    expect(copy.href).toBe("/podcasts/the-test-show");
  });

  it("puts its amount on the rail in the boost tone, not the pledge one", () => {
    expect(renderCopy(row(NotificationType.BOOST_RECORDED)).amount).toEqual({
      cents: 1500,
      tone: "sky",
    });
  });
});
