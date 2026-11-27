import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/pledging/shared";
import { adminPledgeKeys } from "@/lib/queryKeys";
import { fetchAuthedJson, useOptionalAccessToken } from "@/components/pledges/authedFetch";
import type {
  AnomalyRow,
  MissingReceiptRow,
  PledgeObservabilityPayload,
  StaleReservationRow,
} from "@/legacy/to-port/api/v2/admin/pledges/observability";

/**
 * The reconcile surface (R6). Everything on this page is a state where the code
 * deliberately refused to guess, so the page offers no resolve control anywhere:
 * a row leaves by someone fixing the underlying pledge, which the predicates
 * notice on their own because they are stateless.
 *
 * NOTHING AUTO-RESOLVES A `conditional_charge` RESERVATION, ever. Stripe
 * idempotency keys expire in about 24 hours, so replaying one is a SECOND CHARGE
 * rather than a retry, and `lib/pledging/attempts.ts` already refuses on exactly
 * that ground. The split by purpose below is that refusal made visible.
 */

/** One name per list, so a heading and an "unavailable" warning cannot disagree. */
const SECTION_TITLES = {
  staleReservations: "Stale charge reservations",
  anomalies: "Unactioned anomalies",
  missingReceipts: "Missing receipts",
} as const;

/**
 * P4 declared this an explicit deviation from CLAUDE.md's no-new-SWR rule, because the admin section
 * this panel mounts in was SWR end to end and it would convert with its host in P5. This is that
 * conversion (P5-R1b), so the deviation is closed. THREE of the four anti-stale options went with it
 * because they are TanStack defaults; the fourth, `keepPreviousData`, is opt-in as `placeholderData` and
 * is deliberately NOT passed here (F11) — this key changes only on a token rotation, and an admin
 * reconcile list is one surface where showing a stale row is worse than showing none.
 */
function useAdminPledgeObservability() {
  const accessToken = useOptionalAccessToken();

  const { data, error, isLoading } = useQuery<PledgeObservabilityPayload>({
    queryKey: adminPledgeKeys.observability(accessToken ?? ""),
    queryFn: () =>
      fetchAuthedJson<PledgeObservabilityPayload>([
        "/api/v2/admin/pledges/observability",
        accessToken!,
      ]),
    enabled: Boolean(accessToken),
  });

  return { data, error, isLoading };
}

function EmptyRow({ children }: { children: React.ReactNode }) {
  return <div className="text-sm text-muted-foreground">{children}</div>;
}

function RowShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-200/70 bg-gray-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-white/[0.03]">
      {children}
    </div>
  );
}

export function PledgeObservabilityPanel() {
  const { data, error, isLoading } = useAdminPledgeObservability();

  if (isLoading) {
    return <EmptyRow>Loading the reconcile lists.</EmptyRow>;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2.5 text-sm text-rose-600 dark:text-rose-300">
        The reconcile lists could not be loaded, so this page is not reporting on anything. Treat
        it as unknown, not as clear.
      </div>
    );
  }

  // Split on the predicate's OWN flag. Re-deriving it from `purpose` here would
  // put "may this ever be touched automatically" in two places, and the SQL one
  // carries the reasoning.
  const conditionalStale = data.staleReservations.filter((row) => row.human_only);
  const setupStale = data.staleReservations.filter((row) => !row.human_only);

  return (
    <div className="space-y-4">
      {/*
        THE ONE ASSERTION THIS PAGE CANNOT GET WRONG. An empty list here means
        "nothing needs a human". A predicate that failed to read produces the same
        empty list, so it is named instead, and the difference is stated in words.
      */}
      {data.unavailable.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <div data-testid="observability-unavailable">
            These lists could not be read, so an empty result below does not mean they are clear:{" "}
            {data.unavailable.map((key) => SECTION_TITLES[key]).join(", ")}.
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{SECTION_TITLES.staleReservations}</CardTitle>
          <CardDescription>
            A reservation with no Stripe intent recorded means a call went out and its outcome is
            unknown. It does not mean nothing happened.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Conditional charge</span>
              <Badge variant="outline" className="border-rose-500/20 bg-rose-500/10 text-rose-500">
                Human only
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Never retried automatically. Stripe idempotency keys expire after about 24 hours, so
              a replay would be a second charge. Establish whether money moved before touching the
              pledge.
            </p>
            {conditionalStale.length === 0 ? (
              <EmptyRow>None.</EmptyRow>
            ) : (
              conditionalStale.map((row: StaleReservationRow) => (
                <RowShell key={row.attempt_id}>
                  <div className="font-medium">Pledge {row.pledge_id}</div>
                  <div className="text-xs text-muted-foreground">
                    Attempt {row.attempt_key} · reserved {formatDate(row.reserved_at)} ·{" "}
                    {Math.round(row.age_hours)}h ago
                  </div>
                </RowShell>
              ))
            )}
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold">Setup</div>
            <p className="text-xs text-muted-foreground">
              A SetupIntent moves no money, so a stale one is safe to replay and is here for the
              count and the trend.
            </p>
            {setupStale.length === 0 ? (
              <EmptyRow>None.</EmptyRow>
            ) : (
              setupStale.map((row: StaleReservationRow) => (
                <RowShell key={row.attempt_id}>
                  <div className="font-medium">Pledge {row.pledge_id}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.purpose} · reserved {formatDate(row.reserved_at)} ·{" "}
                    {Math.round(row.age_hours)}h ago
                  </div>
                </RowShell>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{SECTION_TITLES.anomalies}</CardTitle>
          <CardDescription>
            Events where a payment fact arrived and the pledge row could not follow. There is no
            actioned flag to tick: fix the pledge and the row leaves this list.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.anomalies.length === 0 ? (
            <EmptyRow>None.</EmptyRow>
          ) : (
            data.anomalies.map((row: AnomalyRow) => (
              <RowShell key={row.event_id}>
                <div className="font-medium">{row.flag}</div>
                <div className="text-xs text-muted-foreground">
                  Pledge {row.pledge_id} · {row.event_type} · {formatDate(row.occurred_at)}
                </div>
                {row.description && (
                  <div className="mt-1 text-xs text-muted-foreground">{row.description}</div>
                )}
                {/*
                  The pair it OBSERVED beside the pair the pledge is in NOW. The
                  predicate only returns a row while those still make it anomalous,
                  so seeing both is what tells an operator what to fix.
                */}
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Observed ({row.observed_status ?? "?"}, {row.observed_conditional_status ?? "?"})
                  {" "}· now ({row.current_status}, {row.current_conditional_status})
                </div>
              </RowShell>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{SECTION_TITLES.missingReceipts}</CardTitle>
          <CardDescription>
            An affirmed consent with no confirmation receipt on the outbox at all. The self-healing
            net under the enqueue: an affirmation is never rolled back because a receipt insert
            failed, so this is how that gap becomes visible instead of silent. A suppressed or
            failed communication does NOT appear here, because the receipt exists and is readable,
            which is what D10 asks for.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {/*
            Parity with the two lists above, which each state what an operator does.
            The SQL COMMENT carries the same guidance for all three.
          */}
          {/*
            `{" "}` before the <code> is load-bearing: JSX drops a newline that sits
            next to a tag, so without it the text NODE reads
            "Whilepledge_communications_enabled". `px-1` hides that visually while
            the copied and screen-read text stays glued, which is the version that
            matters. A test asserts the space survives.
          */}
          <p className="text-xs text-muted-foreground">
            The exit for a row here is a communications row. While{" "}
            <code className="px-1">pledge_communications_enabled</code> is false every affirmation
            appears on this list by design, so today the list is expected to be long and the action
            is to read it, not to clear it.
          </p>
          {/*
            Two populations, and conflating them would send an operator hunting for a
            fault in rows that are behaving exactly as designed.
          */}
          <p className="text-xs text-muted-foreground">
            Rows affirmed BEFORE the switch is turned on are that designed backlog, and they stay
            listed permanently: no receipt was ever enqueued for them and no backfill tool exists,
            so nothing will clear them until one is written or each is enqueued by hand. Only a row
            affirmed AFTER the flip means a fresh miss.
          </p>
          {data.missingReceipts.length === 0 ? (
            <EmptyRow>None.</EmptyRow>
          ) : (
            data.missingReceipts.map((row: MissingReceiptRow) => (
              <RowShell key={row.consent_id}>
                <div className="font-medium">Pledge {row.pledge_id}</div>
                <div className="text-xs text-muted-foreground">
                  Affirmed {formatDate(row.confirmed_at)} · {Math.round(row.age_minutes)} min ago
                  {row.is_current_consent ? "" : " · superseded consent"}
                </div>
              </RowShell>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        <span>
          Nothing on this page resolves itself and nothing here offers a resolve button. Each list
          is recomputed from current state every time it loads.
        </span>
      </div>
    </div>
  );
}

export default PledgeObservabilityPanel;
