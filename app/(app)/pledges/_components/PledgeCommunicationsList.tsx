import { formatDate } from "@/lib/pledging/shared";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import type { PledgeCommunicationSummary as PledgeCommunication } from "@/services/pledges";

/**
 * Copy of `components/pledges/PledgeCommunicationsList.tsx`, unchanged.
 *
 * What we said we would tell you, and whether it left (D10).
 *
 * THE WORD "DELIVERED" DOES NOT APPEAR HERE AND MUST NOT (R3). The terminal
 * success state is `accepted`, which means Resend accepted the API call. No
 * bounce or complaint webhook exists in this repo, so delivery is not something
 * we know. `provider_message_id` is stored against the day it becomes knowable;
 * until then "Sent to your email" is the strongest true claim, and a stronger one
 * on a money receipt is the kind of small lie a dispute is read against.
 *
 * A suppressed or failed row is rendered as loudly as a sent one. That is the
 * whole point: the durability promise is not "email always works", it is "you can
 * always read what happened", and a receipt list that quietly omitted its
 * failures would satisfy the letter of that while inverting it.
 */

interface StatusPresentation {
  label: string;
  className: string;
  /** Rendered under the subject when set. Explains a state the fan did not cause. */
  explain?: (row: PledgeCommunication) => string;
}

const STATUS_PRESENTATION: Record<string, StatusPresentation> = {
  pending: {
    label: "Queued",
    className: "text-gray-500 dark:text-gray-400",
    explain: () => "Queued to send.",
  },
  sending: {
    label: "Sending",
    className: "text-gray-500 dark:text-gray-400",
  },
  accepted: {
    label: "Sent to your email",
    className: "text-emerald-600 dark:text-emerald-400",
  },
  failed: {
    label: "Not sent",
    className: "text-rose-600 dark:text-rose-400",
    explain: (row) =>
      `We tried ${row.attempts} ${row.attempts === 1 ? "time" : "times"} and could not send this. It stays on this list, and you can reach us at ${PLEDGE_CONTACT_EMAIL}.`,
  },
  suppressed: {
    label: "Not sent",
    className: "text-amber-600 dark:text-amber-400",
    explain: (row) =>
      row.suppression_reason
        ? `Held back: ${row.suppression_reason}`
        : "Held back because we have no usable email address for your account.",
  },
  canceled: {
    label: "Canceled",
    className: "text-gray-500 dark:text-gray-400",
  },
};

/**
 * An unrecognized status is reported as unrecognized rather than mapped onto the
 * nearest friendly word. The set is CHECK-constrained in the database, so this
 * branch means the two have drifted, and inventing a label would hide that.
 */
function presentationFor(status: string): StatusPresentation {
  return (
    STATUS_PRESENTATION[status] ?? {
      label: status,
      className: "text-gray-500 dark:text-gray-400",
    }
  );
}

interface Props {
  communications: PledgeCommunication[];
  isLoading: boolean;
  hasLoaded: boolean;
  error?: unknown;
}

export function PledgeCommunicationsList({ communications, isLoading, hasLoaded, error }: Props) {
  /**
   * THE FOURTH STATE, and it is reachable on every first open. While the access
   * token is still resolving the SWR key is null, so nothing is in flight
   * (`isLoading` false), nothing has arrived (`hasLoaded` false) and nothing
   * failed. Without this branch all four blocks below are false and the section
   * renders as a bare heading — and on a receipt list, silence reads as "there
   * are none", which is the one thing this surface must never imply by accident.
   */
  const settled = hasLoaded || Boolean(error);
  const waiting = !isLoading && !settled;

  return (
    <div className="space-y-2 border-t pt-3" data-testid="pledge-communications">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Emails about this pledge
      </div>

      {(isLoading || waiting) && (
        <div className="text-xs text-gray-500 dark:text-gray-400" data-testid="pledge-communications-loading">
          Loading your receipts.
        </div>
      )}

      {/*
        A failed fetch says so. Rendering the empty state here would tell a fan
        that nothing was sent, which is a claim this component cannot support
        when it could not read the list.
      */}
      {!isLoading && !waiting && Boolean(error) && (
        <div className="text-xs text-rose-600 dark:text-rose-400">
          We could not load your receipts. This does not affect your pledge.
        </div>
      )}

      {!isLoading && !waiting && !error && hasLoaded && communications.length === 0 && (
        <div className="text-xs text-gray-500 dark:text-gray-400">
          No emails have been queued for this pledge yet.
        </div>
      )}

      {communications.map((row) => {
        const presentation = presentationFor(row.status);
        const explanation = presentation.explain?.(row);
        return (
          <div key={row.id} className="space-y-0.5" data-testid="pledge-communication-row">
            <div className="flex justify-between gap-4 text-xs">
              <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-200">
                {row.subject}
              </span>
              <span className={`flex-shrink-0 font-medium ${presentation.className}`}>
                {presentation.label}
              </span>
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500">
              {formatDate(row.accepted_at ?? row.created_at)}
            </div>
            {explanation && (
              <div className="text-[11px] text-gray-500 dark:text-gray-400">{explanation}</div>
            )}
          </div>
        );
      })}

      {communications.length > 0 && (
        <div className="pt-1 text-[11px] text-gray-400 dark:text-gray-500">
          Sent means our email provider accepted the message from us. We cannot confirm it
          reached your inbox.
        </div>
      )}
    </div>
  );
}

