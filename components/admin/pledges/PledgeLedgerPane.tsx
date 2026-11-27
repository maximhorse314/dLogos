"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PledgeContract, PledgeStatus } from "@/interfaces/pledge";
import { formatCents, formatDate } from "@/lib/pledging/shared";
import {
  filterPledgeLedger,
  type PledgeLedgerStateFilter,
} from "@/components/admin/pledges/adminPledgeModel";

const STATUS_FILTERS: Array<{ value: PledgeLedgerStateFilter; label: string }> = [
  { value: "all", label: "All states" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "failed", label: "Failed" },
  { value: "expired", label: "Expired" },
  { value: "canceled", label: "Canceled" },
  { value: "refunded", label: "Refunded" },
];

function stateLabel(value: string) {
  return value.replaceAll("_", " ");
}

function stateVariant(status: PledgeStatus): "default" | "destructive" | "outline" | "secondary" {
  if (status === "confirmed") return "default";
  if (status === "failed") return "destructive";
  if (status === "pending") return "secondary";
  return "outline";
}

export function PledgeLedgerPane({
  pledges,
  isLoading,
  error,
}: {
  pledges: PledgeContract[];
  isLoading: boolean;
  error: unknown;
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [status, setStatus] = useState<PledgeLedgerStateFilter>("all");
  const filteredPledges = useMemo(
    () => filterPledgeLedger(pledges, { query: deferredQuery, status }),
    [deferredQuery, pledges, status]
  );

  return (
    <Card data-admin-pane="pledge-ledger">
      <CardHeader>
        <CardTitle>All pledges</CardTitle>
        <CardDescription>
          The complete service-role ledger, including drafts and terminal states. Public privacy
          choices do not hide records from this operator view.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="space-y-2">
            <Label htmlFor="pledge-ledger-search">Search the ledger</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="pledge-ledger-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Show, nominee, beneficiary or pledge id"
                className="pl-9"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pledge-ledger-status">Pledge state</Label>
            <select
              id="pledge-ledger-status"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={status}
              onChange={(event) => setStatus(event.target.value as PledgeLedgerStateFilter)}
            >
              {STATUS_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
            <span>The pledge ledger could not be loaded. Reload before taking an action.</span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-2" aria-label="Loading pledge ledger">
            {[0, 1, 2].map((row) => (
              <div key={row} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : filteredPledges.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {pledges.length === 0
              ? "No pledges have been recorded."
              : "No pledges match these filters."}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Showing {filteredPledges.length} of {pledges.length} pledge
              {pledges.length === 1 ? "" : "s"}.
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nomination</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Conditional</TableHead>
                  <TableHead>Beneficiary</TableHead>
                  <TableHead>Visibility</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPledges.map((pledge) => (
                  <TableRow key={pledge.id} data-pledge-ledger-row={pledge.id}>
                    <TableCell className="min-w-56">
                      <div className="font-medium">{pledge.guest_name}</div>
                      <div className="text-xs text-muted-foreground">{pledge.podcast_name}</div>
                      <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                        {pledge.id}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono font-medium">
                      {formatCents(pledge.total_amount_cents)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={stateVariant(pledge.status)}>{stateLabel(pledge.status)}</Badge>
                    </TableCell>
                    <TableCell>
                      <div>{stateLabel(pledge.conditional_status)}</div>
                      {pledge.latest_error_message ? (
                        <div className="mt-1 max-w-64 text-xs text-destructive">
                          {pledge.latest_error_message}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-56">
                      {pledge.recipient_organization_name ?? "Not assigned"}
                    </TableCell>
                    <TableCell>{pledge.is_public ? "Public" : "Private"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(pledge.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
