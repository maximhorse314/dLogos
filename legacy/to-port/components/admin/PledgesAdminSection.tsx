"use client";

import { useCallback, useMemo, useState } from "react";
import { Ban, Banknote, CheckCircle2, CreditCard, ExternalLink, Link2, Loader2, RefreshCw, Search, Send, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isPledgesAdminTab } from "@/lib/admin/adminLinks";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useAdminDisbursementsQueue,
  useAdminEveryOrgSearch,
  useAdminPledges,
  useAdminOrganizationSuggestions,
  usePledgeAdminQueue,
  useVerifiedOrganizations,
} from "@/hooks/usePledges";
import { formatCents, formatDate } from "@/lib/pledging/shared";
import {
  organizationDisplayName,
  organizationInitials,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";
import { PledgeObservabilityPanel } from "@/legacy/to-port/components/pledges/PledgeObservabilityPanel";
import { PledgeBeneficiariesPane } from "@/components/admin/pledges/PledgeBeneficiariesPane";
import { OrganizationImageEditor } from "@/components/admin/pledges/OrganizationImageEditor";
import { OrganizationDetailsEditor } from "@/components/admin/pledges/OrganizationDetailsEditor";
import { PledgeLedgerPane } from "@/components/admin/pledges/PledgeLedgerPane";
import { PledgeSettingsPane } from "@/components/admin/pledges/PledgeSettingsPane";
import { PledgeSwitchesPane } from "@/components/admin/pledges/PledgeSwitchesPane";
import { toast as sonnerToast } from "sonner";

interface DisbursementDialogState {
  kind: "send_now" | "send_later";
  organizationId: string;
  organizationName: string;
  nominationKey?: string;
  episodeLabel?: string;
  netCents: number;
  pledgeCount: number;
}

export function PledgesAdminSection({ initialTab }: { initialTab?: string } = {}) {
  const {
    queue,
    error: queueError,
    isLoading: isQueueLoading,
    confirmEpisode,
    closePledging,
    chargeQueue,
    refundPledge,
  } = usePledgeAdminQueue();
  const { organizations, updateOrganization, setOrganizationImage, importFromEveryOrg } = useVerifiedOrganizations({ admin: true });
  const { suggestions, reviewSuggestion } = useAdminOrganizationSuggestions();
  const { pledges, error: pledgeError, isLoading: isPledgeLoading } = useAdminPledges();
  const {
    queues: disbursementQueues,
    markSendNowDisbursed,
    markSendLaterDisbursed,
  } = useAdminDisbursementsQueue();
  const [episodeUrls, setEpisodeUrls] = useState<Record<string, string>>({});
  const [everyOrgQuery, setEveryOrgQuery] = useState("");
  const [importingEin, setImportingEin] = useState<string | null>(null);
  const { results: everyOrgResults, isLoading: isSearchingEveryOrg } = useAdminEveryOrgSearch(everyOrgQuery);
  const [disbursementDialog, setDisbursementDialog] = useState<DisbursementDialogState | null>(null);
  const [disbursementReference, setDisbursementReference] = useState("");
  const [isSubmittingDisbursement, setIsSubmittingDisbursement] = useState(false);

  const handleImportFromEveryOrg = useCallback(
    async (result: { ein: string; profileUrl: string; name: string }, existingId?: string) => {
      setImportingEin(result.ein);
      try {
        const slug = result.profileUrl
          ?.replace(/^https?:\/\/(www\.)?every\.org\//, "")
          .split("/")[0]
          ?.split("?")[0]
          ?.split("#")[0];
        await importFromEveryOrg({
          slug: slug || undefined,
          ein: result.ein || undefined,
          id: existingId,
        });
        sonnerToast.success(
          existingId ? `Re-synced ${result.name} from every.org` : `Imported ${result.name}`
        );
        if (!existingId) setEveryOrgQuery("");
      } catch (error) {
        sonnerToast.error(error instanceof Error ? error.message : "Import failed");
      } finally {
        setImportingEin(null);
      }
    },
    [importFromEveryOrg]
  );

  const handleResyncOrganization = useCallback(
    async (org: { id: string; name: string; every_org_slug?: string | null; ein?: string | null }) => {
      if (!org.every_org_slug && !org.ein) {
        sonnerToast.error(`${org.name} is not linked to an every.org entry. Search and import it from the panel above.`);
        return;
      }
      setImportingEin(org.ein ?? org.every_org_slug ?? null);
      try {
        await importFromEveryOrg({
          id: org.id,
          slug: org.every_org_slug ?? undefined,
          ein: org.ein ?? undefined,
        });
        sonnerToast.success(`Re-synced ${org.name} from every.org`);
      } catch (error) {
        sonnerToast.error(error instanceof Error ? error.message : "Re-sync failed");
      } finally {
        setImportingEin(null);
      }
    },
    [importFromEveryOrg]
  );

  const handleSubmitDisbursement = useCallback(async () => {
    if (!disbursementDialog) return;
    const reference = disbursementReference.trim();
    if (reference.length < 3) {
      sonnerToast.error("Reference number is required (ACH trace, check number, wire ref, etc.)");
      return;
    }

    setIsSubmittingDisbursement(true);
    try {
      if (disbursementDialog.kind === "send_now") {
        const result = await markSendNowDisbursed({
          organization_id: disbursementDialog.organizationId,
          reference,
        });
        sonnerToast.success(
          `Marked ${result.updated_count} pledge${result.updated_count === 1 ? "" : "s"} disbursed to ${disbursementDialog.organizationName}`
        );
      } else {
        if (!disbursementDialog.nominationKey) {
          throw new Error("Missing nomination key");
        }
        const result = await markSendLaterDisbursed({
          organization_id: disbursementDialog.organizationId,
          nomination_key: disbursementDialog.nominationKey,
          reference,
        });
        sonnerToast.success(
          `Marked ${result.updated_count} send-later pledge${result.updated_count === 1 ? "" : "s"} disbursed to ${disbursementDialog.organizationName}`
        );
      }
      setDisbursementDialog(null);
      setDisbursementReference("");
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to mark disbursement");
    } finally {
      setIsSubmittingDisbursement(false);
    }
  }, [disbursementDialog, disbursementReference, markSendNowDisbursed, markSendLaterDisbursed]);

  /**
   * EPISODE CONFIRMATION. The wording changed with the mechanism: this used to be the write that
   * put every matching pledge into `scheduled_for_charge`, and it is now an ATTESTATION that an
   * episode exists, from which the staging marker is derived. So the toast reports what was staged
   * rather than claiming a release was "verified" by the act of typing a URL.
   */
  const handleConfirmEpisode = async (nominationKey: string, episodeUrl: string) => {
    if (!episodeUrl) {
      sonnerToast.error("Add an episode URL before confirming the episode");
      return;
    }

    try {
      const result = await confirmEpisode(nominationKey, episodeUrl);
      const staged = result?.staged_count ?? 0;
      sonnerToast.success(
        staged > 0
          ? `Episode confirmed. ${staged} pledge${staged === 1 ? "" : "s"} staged for charge.`
          : "Episode confirmed. No pledges were waiting on it."
      );
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to confirm the episode");
    }
  };

  /**
   * ADMIN CLOSE (D9, R1). This revokes every open pledge on the nomination and emails each backer,
   * so it asks twice: once for the reason, which reaches the fan VERBATIM in the mandatory email,
   * and once for a confirmation that names what is about to happen. An irreversible fan-out behind
   * one click is the shape this pair exists to prevent.
   */
  const handleClosePledging = async (nominationKey: string) => {
    const reason = window
      .prompt("Why is pledging closing for this nomination? Backers are told this reason.")
      ?.trim();

    if (!reason) {
      sonnerToast.error("A closure reason is required");
      return;
    }

    if (
      !window.confirm(
        "This revokes every open pledge on this nomination and emails each backer. Nothing is charged. Continue?"
      )
    ) {
      return;
    }

    try {
      const result = await closePledging(nominationKey, reason);
      const closed = result?.closed_count ?? 0;
      sonnerToast.success(
        `Pledging closed. ${closed} pledge${closed === 1 ? "" : "s"} revoked, and each backer was emailed.`
      );
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to close pledging");
    }
  };

  const handleChargeQueue = async (nominationKey: string) => {
    try {
      const result = await chargeQueue(nominationKey);
      const failedCount = result.results.filter((item) => !item.success).length;
      if (failedCount > 0) {
        sonnerToast.error(`${failedCount} later charge${failedCount === 1 ? "" : "s"} failed`);
        return;
      }
      sonnerToast.success("Active later pledges charged");
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to charge later pledges");
    }
  };

  const handleRefund = async (pledgeId: string) => {
    const reason = window.prompt("Why are you issuing this refund?")?.trim();
    if (!reason) {
      sonnerToast.error("Refund reason is required");
      return;
    }

    try {
      await refundPledge(pledgeId, reason);
      sonnerToast.success("Refund recorded");
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to refund pledge");
    }
  };

  const handleReviewSuggestion = async (suggestionId: string, status: "approved" | "rejected") => {
    try {
      await reviewSuggestion(suggestionId, status);
      sonnerToast.success(status === "approved" ? "Suggestion approved" : "Suggestion rejected");
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : `Failed to ${status} suggestion`);
    }
  };

  const refundablePledges = useMemo(
    () =>
      pledges.filter(
        (pledge) =>
          pledge.status === "confirmed" || pledge.status === "refunded" || pledge.conditional_status === "charged"
      ),
    [pledges]
  );

  return (
    <Tabs defaultValue={isPledgesAdminTab(initialTab) ? initialTab : "release"} className="space-y-6">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5 xl:grid-cols-9">
        <TabsTrigger value="release">Episodes</TabsTrigger>
        <TabsTrigger value="switches">Switches</TabsTrigger>
        <TabsTrigger value="beneficiaries">Beneficiaries</TabsTrigger>
        <TabsTrigger value="ledger">Ledger</TabsTrigger>
        <TabsTrigger value="disbursements">Disbursements</TabsTrigger>
        <TabsTrigger value="refunds">Refunds</TabsTrigger>
        <TabsTrigger value="organizations">Organizations</TabsTrigger>
        <TabsTrigger value="suggestions">Suggestions</TabsTrigger>
        <TabsTrigger value="reconcile">Reconcile</TabsTrigger>
        <TabsTrigger value="settings">Settings</TabsTrigger>
      </TabsList>

      <TabsContent value="release" className="space-y-4">
        {queueError ? (
          <Card className="border-destructive/30">
            <CardContent className="py-6 text-sm text-destructive">
              The episode queue could not be loaded. Reload before confirming or closing a nomination.
            </CardContent>
          </Card>
        ) : null}
        {isQueueLoading ? (
          <div className="space-y-2" aria-label="Loading episode queue">
            {[0, 1].map((row) => (
              <div key={row} className="h-36 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : null}
        {!isQueueLoading && !queueError && queue.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No nominations have standing conditional pledges awaiting an episode decision.
            </CardContent>
          </Card>
        ) : null}
        {queue.map((item) => (
          <Card key={item.nomination_key}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>
                  {item.guest_name} on {item.podcast_name}
                </span>
                <Badge variant="outline" className="bg-violet-500/10 text-violet-500 border-violet-500/20">
                  {item.pledge_count} pledges
                </Badge>
              </CardTitle>
              <CardDescription>
                {formatCents(item.active_later_amount_cents)} in active later charges waiting on the episode being confirmed.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
                <Input
                  placeholder="Episode URL"
                  value={episodeUrls[item.nomination_key] ?? item.episode_url ?? ""}
                  onChange={(event) =>
                    setEpisodeUrls((current) => ({
                      ...current,
                      [item.nomination_key]: event.target.value,
                    }))
                  }
                />
                <Button
                  variant="outline"
                  disabled={Boolean(item.episode_url || item.release_verified_at)}
                  onClick={() =>
                    void handleConfirmEpisode(
                      item.nomination_key,
                      episodeUrls[item.nomination_key] ?? item.episode_url ?? ""
                    )
                  }
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  {item.episode_url || item.release_verified_at
                    ? "Episode confirmed"
                    : "Confirm episode"}
                </Button>
                <Button
                  onClick={() => void handleChargeQueue(item.nomination_key)}
                  disabled={item.active_later_amount_cents === 0}
                >
                  <CreditCard className="mr-2 h-4 w-4" />
                  Charge active pledges
                </Button>
                {/*
                  D9 + R1. Closing revokes every open pledge on the nomination and emails each
                  backer, so it is styled as the destructive action it is and confirms twice
                  (reason, then intent) inside the handler.
                */}
                <Button
                  variant="destructive"
                  onClick={() => void handleClosePledging(item.nomination_key)}
                  disabled={item.pledge_count === 0}
                >
                  <Ban className="mr-2 h-4 w-4" />
                  Close pledging
                </Button>
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span>Latest pledge: {formatDate(item.latest_created_at)}</span>
                {item.release_verified_at && <span>Verified: {formatDate(item.release_verified_at)}</span>}
                {item.episode_url && (
                  <Link href={item.episode_url} className="inline-flex items-center gap-1 underline">
                    Open episode
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </TabsContent>

      {/*
        The pane no longer takes a client-derived freeze count: the route reports
        `freeze_active` per assignment, computed from the trigger's own predicate and
        the non-production override, so the pane and the database cannot disagree.
      */}
      <TabsContent value="switches">
        <PledgeSwitchesPane />
      </TabsContent>

      <TabsContent value="beneficiaries">
        <PledgeBeneficiariesPane organizations={organizations} />
      </TabsContent>

      <TabsContent value="settings">
        <PledgeSettingsPane />
      </TabsContent>

      <TabsContent value="ledger">
        <PledgeLedgerPane
          pledges={pledges}
          isLoading={isPledgeLoading}
          error={pledgeError}
        />
      </TabsContent>

      <TabsContent value="disbursements" className="space-y-6">
        {/* --- Send-now pending ---------------------------------------- */}
        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <Banknote className="h-4 w-4" />
              Send-now pending
            </h3>
            <p className="text-sm text-muted-foreground">
              The unconditional portion of every confirmed pledge that hasn&apos;t been ACH&apos;d to the beneficiary yet.
              Batched per organization. One ACH covers every pending pledge for that organization.
            </p>
          </div>

          {disbursementQueues.send_now.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Nothing pending. All captured send-now amounts have been marked disbursed.
              </CardContent>
            </Card>
          ) : (
            disbursementQueues.send_now.map((item) => (
              <Card key={`send-now-${item.organization_id}`}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-3 text-base">
                    {item.organization_image_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.organization_image_url}
                        alt={item.organization_name}
                        className="h-8 w-8 flex-shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted">
                        <Sparkles className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                    <span>{item.organization_name}</span>
                    <Badge variant="outline" className="ml-auto">
                      {item.pledge_count} pledge{item.pledge_count === 1 ? "" : "s"}
                    </Badge>
                  </CardTitle>
                  <CardDescription>
                    Oldest pledge waiting since {formatDate(item.oldest_pending_at)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-col text-sm">
                    <span className="text-2xl font-semibold">{formatCents(item.net_cents)}</span>
                    <span className="text-xs text-muted-foreground">
                      net (gross {formatCents(item.gross_cents)} minus dLogos fee)
                    </span>
                  </div>
                  <Button
                    onClick={() =>
                      setDisbursementDialog({
                        kind: "send_now",
                        organizationId: item.organization_id,
                        organizationName: item.organization_name,
                        netCents: item.net_cents,
                        pledgeCount: item.pledge_count,
                      })
                    }
                  >
                    <Send className="mr-2 h-4 w-4" />
                    Mark disbursed
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        {/* --- Send-later pending --------------------------------------- */}
        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <Banknote className="h-4 w-4" />
              Send-later pending
            </h3>
            <p className="text-sm text-muted-foreground">
              The conditional portion of pledges whose episodes have been verified and charged. Batched per (episode,
              organization). One ACH is recorded per beneficiary per episode.
            </p>
          </div>

          {disbursementQueues.send_later.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Nothing pending. No episodes have charged send-later amounts that haven&apos;t been disbursed yet.
              </CardContent>
            </Card>
          ) : (
            disbursementQueues.send_later.map((item) => (
              <Card key={`send-later-${item.nomination_key}-${item.organization_id}`}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-3 text-base">
                    {item.organization_image_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.organization_image_url}
                        alt={item.organization_name}
                        className="h-8 w-8 flex-shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted">
                        <Sparkles className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                    <span>{item.organization_name}</span>
                    <Badge variant="outline" className="ml-auto">
                      {item.pledge_count} pledge{item.pledge_count === 1 ? "" : "s"}
                    </Badge>
                  </CardTitle>
                  <CardDescription>
                    {item.guest_name} on {item.podcast_name} · charged {formatDate(item.charged_at)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-col text-sm">
                    <span className="text-2xl font-semibold">{formatCents(item.net_cents)}</span>
                    <span className="text-xs text-muted-foreground">
                      net (gross {formatCents(item.gross_cents)} minus dLogos fee)
                    </span>
                  </div>
                  <Button
                    onClick={() =>
                      setDisbursementDialog({
                        kind: "send_later",
                        organizationId: item.organization_id,
                        organizationName: item.organization_name,
                        nominationKey: item.nomination_key,
                        episodeLabel: `${item.guest_name} on ${item.podcast_name}`,
                        netCents: item.net_cents,
                        pledgeCount: item.pledge_count,
                      })
                    }
                  >
                    <Send className="mr-2 h-4 w-4" />
                    Mark disbursed
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value="refunds" className="space-y-4">
        {refundablePledges.map((pledge) => (
          <Card key={pledge.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>
                  {pledge.guest_name} on {pledge.podcast_name}
                </span>
                <Badge variant="outline">{pledge.conditional_status === "charged" ? "charged" : pledge.status}</Badge>
              </CardTitle>
              <CardDescription>
                {formatCents(pledge.send_now_amount_cents)} sent now • {formatCents(pledge.send_later_amount_cents)} later
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                Recipient: {pledge.recipient_organization_name ?? "No organization selected"} • Created {formatDate(pledge.created_at)}
              </div>
              <Button
                variant="outline"
                onClick={() => void handleRefund(pledge.id)}
              >
                Refund
              </Button>
            </CardContent>
          </Card>
        ))}
      </TabsContent>

      <TabsContent value="organizations" className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="h-4 w-4" />
              Add from every.org
            </CardTitle>
            <CardDescription>
              Search every.org&apos;s directory of verified 501(c)(3) nonprofits. Imported orgs are UPSERTed by
              EIN/slug, so re-imports refresh metadata without creating duplicates.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={everyOrgQuery}
                onChange={(event) => setEveryOrgQuery(event.target.value)}
                placeholder="Search by name, slug, or EIN (e.g. 'NAMI', 'donorschoose', '431201653')"
                className="pl-9"
              />
              {isSearchingEveryOrg && (
                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>

            {everyOrgResults.length > 0 && (
              <div className="space-y-2">
                {everyOrgResults.map((result) => {
                  const existing = organizations.find(
                    (org) =>
                      (org.ein && result.ein && org.ein.replace(/[^0-9]/g, "") === result.ein.replace(/[^0-9]/g, "")) ||
                      (org.every_org_profile_url && org.every_org_profile_url === result.profileUrl)
                  );
                  const isImporting = importingEin === result.ein;
                  return (
                    <div
                      key={`${result.ein}-${result.profileUrl}`}
                      className="flex items-start gap-3 rounded-lg border border-border/50 p-3"
                    >
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
                        {result.logoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={result.logoUrl} alt={result.name} className="h-full w-full object-cover" />
                        ) : (
                          <Sparkles className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{result.name}</div>
                            <div className="text-xs text-muted-foreground">EIN {result.ein || "Not listed"}</div>
                          </div>
                          {existing ? (
                            <Badge variant="secondary" className="flex-shrink-0">Already imported</Badge>
                          ) : null}
                        </div>
                        {result.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{result.description}</p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <Button
                            size="sm"
                            variant={existing ? "outline" : "default"}
                            disabled={isImporting}
                            onClick={() => void handleImportFromEveryOrg(result, existing?.id)}
                          >
                            {isImporting ? (
                              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                            ) : existing ? (
                              <RefreshCw className="mr-2 h-3.5 w-3.5" />
                            ) : null}
                            {existing ? "Re-sync" : "Import"}
                          </Button>
                          {result.profileUrl && (
                            <Link
                              href={result.profileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                            >
                              View on every.org <ExternalLink className="h-3 w-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {organizations.map((organization) => (
          <Card key={organization.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-3">
                {/*
                  * THE SAME RESOLVER THE FAN-FACING CARD USES, so this thumbnail is evidence
                  * rather than a second opinion: an admin scanning for organizations that need
                  * a logo is reading exactly what the beneficiary card will draw, initials and
                  * all. The raw `image_url` was rendered here before, which meant a URL that
                  * `getProxiedImageUrl` rejects could look fine in admin and be blank in public.
                  */}
                {organizationLogoUrl(organization.image_url) ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={organizationLogoUrl(organization.image_url) as string}
                    alt={`${organizationDisplayName(organization)} logo`}
                    className="h-8 w-8 flex-shrink-0 rounded-full object-contain"
                  />
                ) : (
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                    {organizationInitials(organizationDisplayName(organization))}
                  </div>
                )}
                <span>{organizationDisplayName(organization)}</span>
              </CardTitle>
              <CardDescription>{organization.display_description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Directed</div>
                  <div className="mt-1 font-medium">{formatCents(organization.total_raised_cents)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Category</div>
                  <div className="mt-1 font-medium">{organization.cause_category ?? "Verified organization"}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Website</div>
                  <Link href={organization.website_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-medium underline">
                    Visit
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-[1fr_auto_auto_auto]">
                {/*
                  * THE LEGAL IDENTITY, SHOWN AND NOT EDITED. This was a live <Input> that PATCHed
                  * `ein` on every keystroke. The EIN is what a remittance is reconciled against and
                  * the legal `name` beside it is what every consent snapshot froze, so neither is
                  * in the editor's schema any more — the route rejects them. A wrong EIN is fixed
                  * by re-importing the right organization from every.org, not by retyping it under
                  * a row that already took pledges.
                  */}
                <div className="min-w-0 text-sm">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Legal identity</div>
                  <div className="mt-1 truncate font-medium">
                    {organization.name}
                    {organization.ein ? ` • EIN ${organization.ein}` : " • No EIN on file"}
                  </div>
                </div>
                <label className="flex items-center gap-3 text-sm">
                  <Switch
                    checked={organization.is_501c3_verified}
                    onCheckedChange={(checked) =>
                      updateOrganization(organization.id, {
                        is_501c3_verified: checked,
                      })
                    }
                  />
                  TEOS verified
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <Switch
                    checked={organization.is_active}
                    onCheckedChange={(checked) =>
                      updateOrganization(organization.id, {
                        is_active: checked,
                      })
                    }
                  />
                  Active
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!organization.every_org_slug && !organization.ein}
                  onClick={() => void handleResyncOrganization(organization)}
                >
                  {importingEin === (organization.ein ?? organization.every_org_slug) ? (
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-2 h-3.5 w-3.5" />
                  )}
                  Re-sync from every.org
                </Button>
              </div>

              <div className="flex flex-wrap items-start gap-2">
                <OrganizationImageEditor organization={organization} onSave={setOrganizationImage} />
                <OrganizationDetailsEditor organization={organization} onSave={updateOrganization} />
              </div>
            </CardContent>
          </Card>
        ))}
      </TabsContent>

      <TabsContent value="suggestions" className="space-y-4">
        {suggestions.map((suggestion) => (
          <Card key={suggestion.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>{suggestion.organization_name}</span>
                <Badge variant="outline">{suggestion.status}</Badge>
              </CardTitle>
              <CardDescription>
                Suggested {formatDate(suggestion.created_at)}
                {suggestion.podcast_name ? ` for ${suggestion.podcast_name}` : ""}
                {suggestion.guest_name ? ` • ${suggestion.guest_name}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Link href={suggestion.website_url} className="inline-flex items-center gap-1 text-sm underline">
                <Link2 className="h-4 w-4" />
                {suggestion.website_url}
              </Link>
              {suggestion.reason && <p className="text-sm text-muted-foreground">{suggestion.reason}</p>}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => void handleReviewSuggestion(suggestion.id, "approved")}
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Approve
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => void handleReviewSuggestion(suggestion.id, "rejected")}
                >
                  Reject
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </TabsContent>

      {/*
        The reconcile lists (P3). The panel lives in components/pledges/ with the
        rest of the pledging surface; this tab is the only thing mounting it, so
        deleting the tab makes the surface unreachable rather than merely hidden.
      */}
      <TabsContent value="reconcile" className="space-y-4">
        <PledgeObservabilityPanel />
      </TabsContent>

      <Dialog
        open={disbursementDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDisbursementDialog(null);
            setDisbursementReference("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {disbursementDialog?.kind === "send_later" ? "send-later" : "send-now"} disbursed
            </DialogTitle>
            <DialogDescription>
              Confirms that dLogos has sent {disbursementDialog ? formatCents(disbursementDialog.netCents) : "$0"} to{" "}
              <span className="font-semibold">{disbursementDialog?.organizationName}</span>
              {disbursementDialog?.episodeLabel ? ` for ${disbursementDialog.episodeLabel}` : ""} and records the
              reference across {disbursementDialog?.pledgeCount ?? 0} pledge
              {disbursementDialog?.pledgeCount === 1 ? "" : "s"}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                ACH trace ID / check number / wire reference
              </label>
              <Input
                value={disbursementReference}
                onChange={(event) => setDisbursementReference(event.target.value)}
                placeholder="e.g. ACH-1234567 or #1042"
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">
              This only records the disbursement in dLogos&apos;s ledger. The actual money movement must already have
              happened in dLogos&apos;s business bank before you click confirm.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDisbursementDialog(null);
                setDisbursementReference("");
              }}
              disabled={isSubmittingDisbursement}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleSubmitDisbursement()}
              disabled={isSubmittingDisbursement || disbursementReference.trim().length < 3}
            >
              {isSubmittingDisbursement ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Confirm disbursement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
