"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, Building2, Globe, Lock, Trash2, Undo2 } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/pledging/shared";
import {
  useAdminBeneficiaries,
  useAdminPledgeSettings,
  usePledgeAdminQueue,
  type AdminBeneficiaryAssignment,
} from "@/hooks/usePledges";
import {
  BENEFICIARY_CHOSEN_BY_VALUES,
  MAX_NOMINATION_BENEFICIARIES,
  type BeneficiaryChosenBy,
  type VerifiedOrganization,
} from "@/interfaces/pledge";
import { beneficiaryChosenByLabel } from "@/lib/nomination/nominationPledgeCopy";

/** What an admin reads in the picker: the same words the fan will see on the card. */
const CHOSEN_BY_OPTION_LABELS: Record<BeneficiaryChosenBy, string> = {
  dlogos: beneficiaryChosenByLabel("dlogos"),
  speaker: beneficiaryChosenByLabel("speaker"),
  show: beneficiaryChosenByLabel("show"),
  fans: beneficiaryChosenByLabel("fans"),
};

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
import {
  beneficiaryAssignmentKey,
  causeChosenBy,
  causeSlotsFor,
  type CauseTarget,
} from "@/components/admin/pledges/adminPledgeModel";
import { CauseTargetPicker } from "@/components/admin/pledges/CauseTargetPicker";
import { CauseSlotList } from "@/components/admin/hub/CauseSlotList";
import { HUB_COPY } from "@/components/admin/hub/copy";
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";
import type { HubSearchSource } from "@/components/admin/hub/types";
import explore from "@/components/explore-delphi/explore.module.css";
import {
  BeneficiaryOrganizationPicker,
  filterEligibleOrganizations,
} from "@/components/admin/pledges/BeneficiaryOrganizationPicker";

/**
 * BENEFICIARY ASSIGNMENT (P6a U9, D4).
 *
 * ## Why this pane exists
 *
 * Every route it calls shipped in P5. What did not exist was any way to reach them
 * without curl -- so an operator could confirm an episode from the admin page and
 * could NOT choose where the money goes, which is the one decision a pledge cannot
 * be taken without. D4 says an admin sets the beneficiary today and a podcaster
 * later; this is the admin half.
 *
 * ## It is NOT driven off the release queue, deliberately
 *
 * The release queue lists nominations that already have standing pledges. A
 * beneficiary has to be assignable BEFORE the first pledge -- the resolver refuses a
 * pledge on a nomination with no eligible assignment -- so a queue-driven UI could
 * never bootstrap one. This pane takes the identity directly, which is what the
 * route takes too.
 *
 * ## Show-level vs nomination-level vs global
 *
 * Leaving the nominee blank sets the SHOW-LEVEL default every nomination on that
 * podcast falls back to. Both are real rows in `nomination_beneficiaries`, and the
 * list marks which is which, because "why is this nomination sending money there" is
 * answered by whichever row is more specific.
 *
 * Below both sits the GLOBAL DEFAULT, one `app_configs` row that applies wherever
 * nothing more specific is set. It is stated at the top of this pane because it is
 * otherwise invisible: a nomination resolving through it appears in NO list here (it
 * has no assignment row until its first pledge materializes one), so an operator
 * reading a short list would conclude those nominations cannot take pledges.
 *
 * ## Freezing is the DATABASE's call, and the SERVER's to report
 *
 * `20260812100202` raises `PLD02` when an assignment is already named by a pledge,
 * and the route turns that into a refusal. This pane used to badge rows from the
 * admin ledger's own pledge counts -- a second prediction of one database rule, made
 * from data this pane happened to have loaded. It now renders the route's
 * `freeze_active`, which is computed from the trigger's exact predicate AND the
 * non-production override. That override is the reason a client-side guess is no
 * longer merely fragile but wrong by construction: a guess cannot see it, so lifting
 * the freeze would leave every badge claiming a lock that no longer exists.
 *
 * The 409 is still surfaced verbatim on submit. The server's flag decides what this
 * pane SAYS; the database decides what happens.
 *
 * ## Why RE-OPEN lives here and CLOSE does not
 *
 * The correction path is close -> re-assign -> re-open, and the middle step is this pane.
 * Close is triggered from the Episodes queue, which lists nominations with standing
 * conditional pledges — so the moment a close succeeds the nomination LEAVES that queue
 * (every pledge is revoked) and its inverse would have nowhere to live. Re-open therefore
 * sits on the row an operator is already looking at while fixing the charity, and appears
 * only on rows the server reports as closed.
 */
export function PledgeBeneficiariesPane({
  organizations,
  searchSource,
}: {
  organizations: VerifiedOrganization[];
  /** Where the target search reads. Default: the live endpoints (the cmd+k search's). Tests inject one. */
  searchSource?: HubSearchSource;
}) {
  const [podcastFilterDraft, setPodcastFilterDraft] = useState("");
  const [podcastFilter, setPodcastFilter] = useState("");
  const { assignments, isLoading, error, assign, remove, freezeOverrideActive, environment, mutate } =
    useAdminBeneficiaries(podcastFilter || null);

  const emptyForm = {
    organizationId: "",
    position: 1,
    chosenBy: "dlogos" as BeneficiaryChosenBy,
  };
  const [form, setForm] = useState(emptyForm);
  /**
   * Where the assignment is written, PICKED rather than typed: a nomination (its podcast id
   * and nominee PROFILE id) or a show (podcast id, nominee null: the show-level default).
   */
  const [target, setTarget] = useState<CauseTarget | null>(null);
  // Built once: a fresh source per render would restart the search's debounce effect.
  const liveSearch = useMemo(() => createLiveHubSearchSource(), []);
  const targetSearch = searchSource ?? liveSearch;
  // The picked target's slots, read through the same hook as the list below (one cache).
  const targetBeneficiaries = useAdminBeneficiaries(target?.podcastId ?? null, null, {
    enabled: Boolean(target),
  });
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  // Close and re-open are one pair of actions on one fact table, so they share a hook even
  // though they are triggered from two panes. The queue query behind it is already mounted
  // by the parent, so this costs a cache read rather than a request.
  const { reopenPledging } = usePledgeAdminQueue();
  const [reopening, setReopening] = useState<string | null>(null);

  const { settings, setDefaultOrganization } = useAdminPledgeSettings();
  const [globalDraft, setGlobalDraft] = useState<string | null>(null);
  const [savingGlobal, setSavingGlobal] = useState(false);
  // The committed value until an operator touches the picker. A `useState` seeded from
  // `settings` would freeze the first render's answer, and this hook's first render has
  // no settings at all.
  const globalSelection = globalDraft ?? settings?.default_organization_id ?? "";

  // Only ELIGIBLE organizations are offered, and the rule lives with the picker so
  // this pane and the nomination page's inline control cannot offer different sets.
  const eligibleOrganizations = useMemo(
    () => filterEligibleOrganizations(organizations),
    [organizations]
  );

  const ineligibleCount = organizations.length - eligibleOrganizations.length;

  async function handleAssign() {
    if (!target) {
      sonnerToast.error(HUB_COPY.causes.target.required);
      return;
    }
    const organizationId = form.organizationId.trim();
    if (!organizationId) {
      sonnerToast.error(HUB_COPY.causes.pickOrganization);
      return;
    }
    setSaving(true);
    try {
      const result = await assign({
        podcast_id: target.podcastId,
        // A picked SHOW is the show-level default. The route treats null and absent the
        // same, so it is sent as null rather than omitted.
        nominee_profile_id: target.nomineeProfileId,
        organization_id: organizationId,
        position: form.position,
        chosen_by: form.chosenBy,
      });
      sonnerToast.success(result.created ? "Beneficiary assigned." : "Beneficiary updated.");
      // The target stays picked, so the next slot can be filled without searching again.
      setForm((f) => ({
        ...emptyForm,
        position: Math.min(f.position + 1, MAX_NOMINATION_BENEFICIARIES),
      }));
    } catch (error) {
      // The route's message says WHY, including the frozen case (PLD02) and the
      // ineligible-organization case (PLD01). Surfaced verbatim: a generic failure
      // here would leave an operator guessing which of the two happened.
      sonnerToast.error(error instanceof Error ? error.message : "Failed to assign the beneficiary");
    } finally {
      setSaving(false);
    }
  }

  /**
   * The value is a PARAMETER, not read from state. Clear sets the draft and saves in
   * the same handler, and reading state there would save the value from the render
   * before the click — i.e. clear would save whatever was already selected.
   */
  async function handleRemove(row: AdminBeneficiaryAssignment) {
    if (
      !window.confirm(
        `Remove ${row.organization_name_snapshot ?? "this beneficiary"} from this nomination? Fans will no longer be able to pick it.`
      )
    ) {
      return;
    }
    setRemoving(row.id);
    try {
      await remove(row.id);
      sonnerToast.success("Beneficiary removed.");
    } catch (error) {
      sonnerToast.error(error instanceof Error ? error.message : "Failed to remove the beneficiary");
    } finally {
      setRemoving(null);
    }
  }

  async function handleSaveGlobalDefault(selection: string) {
    const next = selection.trim() || null;
    setSavingGlobal(true);
    try {
      const updated = await setDefaultOrganization(next);
      setGlobalDraft(null);
      sonnerToast.success(
        updated.default_organization_id
          ? `Global default set to ${updated.default_organization?.name ?? "that organization"}.`
          : "Global default cleared."
      );
    } catch (error) {
      sonnerToast.error(
        error instanceof Error ? error.message : "Failed to save the global default"
      );
    } finally {
      setSavingGlobal(false);
    }
  }

  /**
   * RE-OPEN, and it asks first, because the sentence an operator needs is the one about what
   * re-opening does NOT do: the pledges revoked by the close stay revoked. An admin who
   * expects them back would read a successful re-open as "the nomination is as it was" and
   * wait for a pot that is now empty.
   *
   * The nomination key is the route's own spelling, `podcast::nominee`, with `general` for a
   * show-level row — `parseNominationKey` reads it back on the server.
   */
  async function handleReopen(row: AdminBeneficiaryAssignment) {
    const key = `${row.podcast_id}::${row.nominee_profile_id ?? "general"}`;

    if (
      !window.confirm(
        "Re-open pledging for this nomination? New pledges can land again. The pledges revoked when it closed STAY revoked — those backers were emailed that it was over, and they would have to pledge again."
      )
    ) {
      return;
    }

    // Optional: the route takes a reason or nothing, and an empty box means nothing rather
    // than a failed re-open.
    const reason = window.prompt("Why is it re-opening? (optional, recorded on the closure)")?.trim() || null;

    setReopening(key);
    try {
      const result = await reopenPledging(key, reason);
      await mutate();
      sonnerToast.success(
        result.closure === "already_open"
          ? "Pledging was already open for this nomination."
          : result.pledge_saving_enabled === false
            ? "Pledging re-opened. Pledge saving is still off platform-wide, so nothing can land until Settings turns it back on."
            : "Pledging re-opened. Revoked pledges stay revoked."
      );
    } catch (error) {
      // The route explains the show-wide case by name; a generic failure would leave an
      // operator re-clicking a button that can never work on this row.
      sonnerToast.error(error instanceof Error ? error.message : "Failed to re-open pledging");
    } finally {
      setReopening(null);
    }
  }

  function rowKey(row: AdminBeneficiaryAssignment) {
    return beneficiaryAssignmentKey(row.podcast_id, row.nominee_profile_id);
  }

  function handleApplyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPodcastFilter(podcastFilterDraft.trim());
  }

  return (
    <div className="space-y-6" data-admin-pane="beneficiaries">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4" />
            Global default
          </CardTitle>
          <CardDescription>
            <span data-beneficiary-global-default>
              {settings?.default_organization
                ? `Global default: ${settings.default_organization.name} — applies wherever nothing more specific is set.`
                : settings?.default_organization_id
                  ? "Global default: the configured organization no longer exists, so nothing falls back to it."
                  : "No global default is set, so a nomination with no assignment of its own cannot take pledges."}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {settings?.default_organization && !settings.default_organization.eligible ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
              <span>
                This organization is not active and 501(c)(3)-verified, so the resolver ignores it
                and every nomination relying on the default is refusing pledges. Nothing says so on
                those nominations, which is why it is said here.
              </span>
            </div>
          ) : null}
          <div className="space-y-2">
            <Label id="beneficiary-global-organization-label">Default organization</Label>
            <BeneficiaryOrganizationPicker
              organizations={organizations}
              value={globalSelection}
              onChange={(organizationId) => setGlobalDraft(organizationId)}
              labelledBy="beneficiary-global-organization-label"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {/* The freeze exists to stop this: a nomination that already has pledges
                keeps the recipient its backers consented to, because the first pledge
                writes the inherited assignment down as a real row. */}
            Changing this only moves nominations that have no assignment of their own and no
            pledges yet. A nomination pins its recipient the moment its first pledge is prepared,
            so backers are never re-pointed.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void handleSaveGlobalDefault(globalSelection)}
              disabled={savingGlobal}
            >
              {savingGlobal ? "Saving" : "Save global default"}
            </Button>
            {settings?.default_organization_id ? (
              <Button
                variant="outline"
                disabled={savingGlobal}
                onClick={() => {
                  setGlobalDraft("");
                  void handleSaveGlobalDefault("");
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Assign a beneficiary
          </CardTitle>
          <CardDescription>
            A nomination can have up to {MAX_NOMINATION_BENEFICIARIES} beneficiaries, one per slot; a
            fan picks one when pledging and slot 1 is shown first. Setting a filled slot replaces it.
            Pick a nomination to set its own, or pick a show to set the default every nomination on
            it falls back to. A nomination with no eligible assignment cannot take pledges at all, so
            this is the step that opens pledging rather than a detail after it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* The picker and the slot preview wear the Admin Hub's look (they are its
              components), so they sit in its token root; the inline style keeps the root
              from claiming a full screen of height or its own paper inside this card. */}
          <div
            className={explore.root}
            style={{ minHeight: 0, background: "transparent", display: "flex", flexDirection: "column", gap: 12 }}
            data-beneficiary-target
          >
            <span className="text-sm font-medium">{HUB_COPY.causes.target.label}</span>
            <CauseTargetPicker value={target} onChange={setTarget} searchSource={targetSearch} />
            {target ? (
              <section aria-labelledby="beneficiary-target-current" className="flex flex-col gap-2">
                <h4 id="beneficiary-target-current" className="text-sm font-medium">
                  {HUB_COPY.causes.target.currentTitle}
                </h4>
                {targetBeneficiaries.isLoading ? (
                  <p className="text-sm text-muted-foreground">{HUB_COPY.loading}</p>
                ) : targetBeneficiaries.error ? (
                  <p className="text-sm text-destructive">
                    Beneficiary assignments could not be loaded. Reload before making a change.
                  </p>
                ) : (
                  <CauseSlotList
                    slots={causeSlotsFor(
                      targetBeneficiaries.assignments,
                      target.podcastId,
                      target.nomineeProfileId
                    )}
                    organizations={organizations}
                    names={{
                      speakerName: target.entity.speaker?.name,
                      showName: target.entity.podcast?.name,
                    }}
                  />
                )}
              </section>
            ) : null}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="beneficiary-position">Slot</Label>
              <select
                id="beneficiary-position"
                className={SELECT_CLASS}
                value={form.position}
                onChange={(event) => setForm((f) => ({ ...f, position: Number(event.target.value) }))}
              >
                {Array.from({ length: MAX_NOMINATION_BENEFICIARIES }, (_, i) => i + 1).map((slot) => (
                  <option key={slot} value={slot}>
                    {slot === 1 ? "1 (primary)" : String(slot)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="beneficiary-chosen-by">Chosen by</Label>
              <select
                id="beneficiary-chosen-by"
                className={SELECT_CLASS}
                value={form.chosenBy}
                onChange={(event) =>
                  setForm((f) => ({ ...f, chosenBy: event.target.value as BeneficiaryChosenBy }))
                }
              >
                {BENEFICIARY_CHOSEN_BY_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {CHOSEN_BY_OPTION_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label id="beneficiary-organization-label">Organization</Label>
            <BeneficiaryOrganizationPicker
              organizations={organizations}
              value={form.organizationId}
              onChange={(organizationId) => setForm((f) => ({ ...f, organizationId }))}
              labelledBy="beneficiary-organization-label"
            />
          </div>
          {ineligibleCount > 0 && (
            <p className="text-xs text-muted-foreground">
              {ineligibleCount} organization{ineligibleCount === 1 ? " is" : "s are"} not offered here:
              only active, 501(c)(3)-verified recipients can be assigned, because the resolver refuses
              the rest and a fan would see pledging simply switched off.
            </p>
          )}
          <Button onClick={() => void handleAssign()} disabled={saving}>
            {saving ? "Saving" : "Assign beneficiary"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Current assignments</CardTitle>
          <CardDescription>
            Filter by podcast id to narrow the list. Blank shows every assignment.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="space-y-2" onSubmit={handleApplyFilter}>
            <Label htmlFor="beneficiary-podcast-filter">Podcast id filter</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="beneficiary-podcast-filter"
                placeholder="Blank shows all podcasts"
                value={podcastFilterDraft}
                onChange={(event) => setPodcastFilterDraft(event.target.value)}
              />
              <Button type="submit" variant="outline">
                Apply filter
              </Button>
              {podcastFilter ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setPodcastFilterDraft("");
                    setPodcastFilter("");
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </form>

          {error ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
              <span>Beneficiary assignments could not be loaded. Reload before making a change.</span>
            </div>
          ) : null}

          {isLoading ? (
            <div className="space-y-2" aria-label="Loading beneficiary assignments">
              {[0, 1].map((row) => (
                <div key={row} className="h-20 animate-pulse rounded-md bg-muted" />
              ))}
            </div>
          ) : null}

          {/* No zero-state card and no placeholder row: an operator reading an empty
              list has the true answer, which is that nothing is assigned yet. */}
          {!isLoading && !error && assignments.length === 0 && (
            <p className="text-sm text-muted-foreground">No beneficiary assignments yet.</p>
          )}

          {freezeOverrideActive ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
              <span data-beneficiary-freeze-override>
                The beneficiary freeze is lifted on this {environment ?? "non-production"} database,
                so an assignment can be changed even where pledges already name it. Nothing tells
                those backers. Turn it off in Settings when you are done.
              </span>
            </div>
          ) : null}

          {assignments.map((row) => {
            const namedBy = row.committed_pledge_count ?? 0;
            return (
              <div
                key={row.id}
                data-beneficiary-row={rowKey(row)}
                className="rounded-lg border border-border p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {row.organization_name_snapshot ?? row.organization_id}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">
                      {row.nominee_profile_id ? "Nomination" : "Show default"}
                    </Badge>
                    <Badge variant="outline" data-beneficiary-slot={row.position ?? 1}>
                      Slot {row.position ?? 1}
                    </Badge>
                    {/* The server's own answer: the trigger's predicate AND the
                        override, so this badge and the database cannot disagree. */}
                    {row.freeze_active && (
                      <Badge variant="outline" className="gap-1" data-beneficiary-frozen>
                        <Lock className="h-3 w-3" />
                        {namedBy > 0
                          ? `Frozen by ${namedBy} pledge${namedBy === 1 ? "" : "s"}`
                          : "Frozen"}
                      </Badge>
                    )}
                    {/* Pledges exist and the freeze is lifted anyway. Said out loud:
                        an unlocked row that pledges name is the state most worth
                        knowing about, and a bare absence of a badge would hide it. */}
                    {!row.freeze_active && namedBy > 0 && (
                      <Badge variant="outline" className="gap-1">
                        Named by {namedBy} pledge{namedBy === 1 ? "" : "s"}, unlocked
                      </Badge>
                    )}
                    {!row.organization_eligible && (
                      <Badge variant="destructive" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Organization not eligible
                      </Badge>
                    )}
                    {row.pledging_closed && (
                      <Badge variant="outline" className="gap-1" data-beneficiary-closed>
                        Pledging closed
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2 break-all">
                  <span>Podcast {row.podcast_id}</span>
                  <span>
                    {row.nominee_profile_id
                      ? `Nominee ${row.nominee_profile_id}`
                      : "Show-level assignment"}
                  </span>
                  {row.organization_ein_snapshot ? (
                    <span>EIN {row.organization_ein_snapshot}</span>
                  ) : null}
                  <span data-beneficiary-chosen-by={row.chosen_by ?? ""}>
                    {CHOSEN_BY_OPTION_LABELS[causeChosenBy(row)]}{" "}
                    · set by {row.set_by_role ?? "admin"} on {formatDate(row.created_at)}
                  </span>
                </div>
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={row.freeze_active || removing === row.id}
                    title={row.freeze_active ? "Pledges name this beneficiary, so it cannot be removed." : undefined}
                    onClick={() => void handleRemove(row)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {removing === row.id ? "Removing" : "Remove"}
                  </Button>
                </div>
                {!row.organization_eligible && (
                  <p className="text-xs text-muted-foreground">
                    Pledging is off on this nomination while the organization is inactive or not
                    501(c)(3)-verified. A fan sees the same message as a nomination with no
                    beneficiary at all, so this row is the only place the reason appears.
                  </p>
                )}
                {row.pledging_closed && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      An admin closed pledging for this nomination, so new pledges are refused.
                      Set the right recipient above first — the freeze lifts once every pledge is
                      revoked and none was ever charged — then re-open.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reopening === `${row.podcast_id}::${row.nominee_profile_id ?? "general"}`}
                      onClick={() => void handleReopen(row)}
                    >
                      <Undo2 className="mr-2 h-4 w-4" />
                      {reopening === `${row.podcast_id}::${row.nominee_profile_id ?? "general"}`
                        ? "Re-opening"
                        : "Re-open pledging"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
