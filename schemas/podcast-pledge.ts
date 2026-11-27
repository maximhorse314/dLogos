import { z } from "zod";
import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  formatCents,
} from "@/lib/pledging/shared";

/**
 * CONDITIONAL-ONLY (D1). Every pledge is 0 now / 100 later: the card is saved by a
 * SetupIntent and nothing is captured until the episode is confirmed. That is what
 * makes "no charge, no hold, revoke any time" literally true rather than nearly
 * true, and it is why the send-now presets (100:0, 20:80, 50:50) are gone from the
 * accepted set.
 *
 * The percent fields survive rather than being deleted because the columns, the
 * consent snapshot and `calculateSplitAmountsFromPercentages` are all still keyed
 * on them, and legacy rows carry real send-now values that the webhook and the
 * disbursement queues must keep reading. They are OPTIONAL here: a client that has
 * collapsed its split UI simply omits them and gets the only split there is, while
 * a stale client that still posts 20/80 is refused rather than silently rewritten —
 * quietly turning a fan's 20/80 into 0/100 would change what they agreed to.
 */
export const CONDITIONAL_ONLY_SPLIT = { now: 0, later: 100 } as const;

export const PodcastPledgeCreateSchema = z
  .object({
    /**
     * Bounds are O1's literals, imported from the same constants the DB CHECK is
     * written against. Two sources for one range is how a fan gets a readable "enter
     * an amount in that range" from zod at one boundary and an opaque 23514 at the
     * other.
     */
    total_amount_cents: z
      .number()
      .int()
      .min(PLEDGE_MIN_AMOUNT_CENTS, `Minimum pledge is ${formatCents(PLEDGE_MIN_AMOUNT_CENTS)}`)
      .max(PLEDGE_MAX_AMOUNT_CENTS, `Maximum pledge is ${formatCents(PLEDGE_MAX_AMOUNT_CENTS)}`),
    split_now_percent: z.number().int().min(0).max(100).default(CONDITIONAL_ONLY_SPLIT.now),
    split_later_percent: z.number().int().min(0).max(100).default(CONDITIONAL_ONLY_SPLIT.later),
    /**
     * `recipient_organization_id` IS GONE FROM THE WIRE (D4).
     *
     * The beneficiary is a property of the nomination, set by an admin, and resolved
     * server-side by `resolveBeneficiary`. It used to arrive in this body and be
     * written straight onto the pledge row, which put the earmark's target under the
     * caller's control on a money path.
     *
     * Not merely ignored: absent. A client still sending the field has it STRIPPED by
     * zod (objects are non-strict here) rather than refused, so an older build keeps
     * working and simply stops steering where the money goes.
     */
    /**
     * WHICH of the nomination's beneficiaries the fan picked, when it has more than one.
     * Not a free choice of charity: the route accepts it only if it names one of the
     * organizations an admin set for this nomination (`pickBeneficiary`), and refuses
     * anything else. Absent means the primary.
     */
    beneficiary_organization_id: z.string().uuid().nullish(),
    /** The nominee, by profile slug (a person is never named by their X handle). */
    nominee_slug: z.string().optional(),
    /**
     * O3. The toggle governs PUBLIC surfaces only; identity still reaches the
     * receiving organization either way, which the consent text states plainly.
     */
    is_public: z.boolean().default(true),
    /**
     * Idempotency key for this attempt, minted by the client and reserved in
     * `podcast_pledge_charge_attempts` before Stripe is called. One key per
     * checkout attempt: reusing it returns the intent already created instead of
     * creating a second one, so a double-submit or a retry after a network drop
     * cannot leave two intents against one pledge.
     */
    attempt_key: z.string().uuid("A pledge attempt key is required"),
  })
  .superRefine((value, ctx) => {
    if (value.split_now_percent + value.split_later_percent !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["split_later_percent"],
        message: "Split percentages must add up to 100",
      });
      return;
    }

    if (
      value.split_now_percent !== CONDITIONAL_ONLY_SPLIT.now ||
      value.split_later_percent !== CONDITIONAL_ONLY_SPLIT.later
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["split_now_percent"],
        message: "Pledges are charged only after the episode happens, so the whole amount is conditional",
      });
    }
  });

export type PodcastPledgeCreateInput = z.infer<typeof PodcastPledgeCreateSchema>;

export const PodcastPledgeStatsQuerySchema = z.object({
  x_handle: z.string().optional(),
});
