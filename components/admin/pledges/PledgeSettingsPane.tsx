"use client";

import { useState } from "react";
import { AlertTriangle, HandCoins, ShieldAlert } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useAdminPledgeSettings } from "@/hooks/usePledges";

/**
 * PLEDGE SETTINGS (P6b).
 *
 * Two switches. `pledge_saving_enabled` (may fans save a pledge at all, production
 * included), and the non-production override for D9's beneficiary freeze. Charging is
 * shown, never switched: moving money is not an admin toggle.
 *
 * ## Why the switch exists
 *
 * The freeze refuses to move a nomination's beneficiary once a pledge names it,
 * because the backer's consent sentence names that charity by legal name and EIN.
 * On testnet none of that is real: the pledges are ours, the cards are Stripe test
 * cards, and nobody consented to anything. Without an override, a demo database is
 * permanently pinned to whatever charity somebody picked while testing, and the only
 * way back is a hand-written DELETE against a table whose whole purpose is refusing
 * hand-written DELETEs.
 *
 * ## Why production cannot have it
 *
 * The earmark is what makes the charitable side work: the backer directs the money
 * to a NAMED organization, with dLogos as agent rather than chooser. An admin who
 * can re-point that after affirmation is dLogos choosing on the backer's behalf, and
 * it would happen silently, since the pledge row keeps its own recipient snapshot.
 * So production ignores the row in the resolver AND in the trigger, and the route
 * refuses to write it. This pane states that rather than rendering a dead switch.
 *
 * ## The switch is not the authority
 *
 * The database is. Turning this on changes what the trigger allows and therefore
 * what `freeze_active` reports; the route's 409 is still the backstop that always
 * runs, and both beneficiary surfaces still surface it verbatim.
 */
export const PLEDGE_SETTINGS_COPY = {
  overrideLabel: "Allow beneficiary changes on pledged nominations",
  overrideHelp:
    "Off by default everywhere. When it is on, an admin can re-point a nomination's recipient even though pledges already name it. That is only safe on a database where no backer consented to anything, so this switch works on test and demo databases only.",
  productionLocked:
    "Production ignores this setting. A backer directed their money to a named charity, so the recipient is theirs and not an admin's to change. To change course on a live nomination, close pledging for it: every open pledge is revoked and every backer is emailed the reason.",
  unavailableBadge: "Production",
  activeWarning:
    "The freeze is lifted on this database. Beneficiary changes on nominations that already have pledges will be accepted, and no backer is told. Turn it off when you are done testing.",
  saveFailed: "That setting could not be saved.",
  savingTitle: "Taking pledges",
  savingLabel: "Fans can save pledges",
  savingHelp:
    "A pledge saves the fan's card with Stripe and charges nothing. It is taken only on shows that take pledges (their own switch, or the default below), for a nomination with a cause. Turning this off refuses new pledges and keeps the ones already saved.",
  savingOnSaved: "Pledging is on. Nothing is charged while charging is off.",
  savingOffSaved: "Pledging is paused. Saved pledges are kept.",
  defaultLabel: "Pledging on for every show by default",
  defaultHelp:
    "A show that has never set its own pledging switch follows this. On: every such show takes pledges, to the global default cause unless a nomination or show has its own. A show switched off stays off.",
  defaultOnSaved: "Pledging is on by default for every show without its own switch.",
  defaultOffSaved: "Pledging is off by default. Only shows switched on take pledges.",
  chargingOff: "Charging is off. No card is charged.",
  chargingOn: "Charging is on. Cards are charged when an episode is confirmed.",
} as const;

export function PledgeSettingsPane() {
  const { settings, isLoading, error, setBeneficiaryFreezeOverride, setSavingEnabled, setEnabledByDefault } =
    useAdminPledgeSettings();
  const [defaultSwitchBusy, setDefaultSwitchBusy] = useState(false);
  const defaultOn = settings?.pledge_enabled_by_default ?? false;

  async function handleDefaultToggle(next: boolean) {
    setDefaultSwitchBusy(true);
    try {
      const updated = await setEnabledByDefault(next);
      sonnerToast.success(
        updated.pledge_enabled_by_default ? PLEDGE_SETTINGS_COPY.defaultOnSaved : PLEDGE_SETTINGS_COPY.defaultOffSaved
      );
    } catch (failure) {
      sonnerToast.error(failure instanceof Error ? failure.message : PLEDGE_SETTINGS_COPY.saveFailed);
    } finally {
      setDefaultSwitchBusy(false);
    }
  }
  const [saving, setSaving] = useState(false);
  const [savingSwitchBusy, setSavingSwitchBusy] = useState(false);

  // Unknown reads as OFF and the control stays disabled until the row is read.
  const savingOn = settings?.pledge_saving_enabled ?? false;
  const chargingOn = settings?.pledge_charging_enabled ?? false;

  async function handleSavingToggle(next: boolean) {
    setSavingSwitchBusy(true);
    try {
      const updated = await setSavingEnabled(next);
      sonnerToast.success(
        updated.pledge_saving_enabled
          ? PLEDGE_SETTINGS_COPY.savingOnSaved
          : PLEDGE_SETTINGS_COPY.savingOffSaved
      );
    } catch (failure) {
      sonnerToast.error(
        failure instanceof Error ? failure.message : PLEDGE_SETTINGS_COPY.saveFailed
      );
    } finally {
      setSavingSwitchBusy(false);
    }
  }

  // Unknown reads as LOCKED, in both directions: an unread or failed settings call
  // must never present itself as an unlocked freeze.
  const overrideActive = settings?.beneficiary_freeze_override ?? false;
  const overrideAvailable = settings?.beneficiary_freeze_override_available ?? false;

  async function handleToggle(next: boolean) {
    setSaving(true);
    try {
      const updated = await setBeneficiaryFreezeOverride(next);
      sonnerToast.success(
        updated.beneficiary_freeze_override
          ? "Beneficiary changes unlocked for this test database."
          : "Beneficiary changes locked again."
      );
    } catch (failure) {
      // The route's own sentence, verbatim, including the production refusal. A
      // generic failure would leave an operator guessing whether the switch is
      // broken or whether the environment simply does not allow it.
      sonnerToast.error(
        failure instanceof Error ? failure.message : PLEDGE_SETTINGS_COPY.saveFailed
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6" data-admin-pane="pledge-settings">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HandCoins className="h-4 w-4" />
            {PLEDGE_SETTINGS_COPY.savingTitle}
          </CardTitle>
          <CardDescription>{PLEDGE_SETTINGS_COPY.savingHelp}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-start gap-3">
            <Switch
              checked={savingOn}
              disabled={!settings || isLoading || savingSwitchBusy}
              onCheckedChange={(checked) => void handleSavingToggle(checked)}
              aria-label={PLEDGE_SETTINGS_COPY.savingLabel}
              data-testid="pledge-saving-enabled"
            />
            <span className="space-y-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {PLEDGE_SETTINGS_COPY.savingLabel}
                {settings ? <Badge variant="outline">{settings.environment}</Badge> : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {chargingOn ? PLEDGE_SETTINGS_COPY.chargingOn : PLEDGE_SETTINGS_COPY.chargingOff}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3">
            <Switch
              checked={defaultOn}
              disabled={!settings || isLoading || defaultSwitchBusy}
              onCheckedChange={(checked) => void handleDefaultToggle(checked)}
              aria-label={PLEDGE_SETTINGS_COPY.defaultLabel}
              data-testid="pledge-enabled-by-default"
            />
            <span className="space-y-1">
              <span className="block text-sm font-medium">{PLEDGE_SETTINGS_COPY.defaultLabel}</span>
              <span className="block text-xs text-muted-foreground">{PLEDGE_SETTINGS_COPY.defaultHelp}</span>
            </span>
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Beneficiary freeze
          </CardTitle>
          <CardDescription>
            Once a nomination has committed pledges, its recipient is fixed by the database. This is
            the only way to lift that, and it exists for test databases.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
              <span>
                Pledge settings could not be loaded, so the freeze is shown as locked. Reload before
                changing anything.
              </span>
            </div>
          ) : null}

          <label className="flex items-start gap-3">
            <Switch
              checked={overrideActive}
              disabled={isLoading || saving || !overrideAvailable}
              onCheckedChange={(checked) => void handleToggle(checked)}
              aria-label={PLEDGE_SETTINGS_COPY.overrideLabel}
              data-testid="beneficiary-freeze-override"
            />
            <span className="space-y-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {PLEDGE_SETTINGS_COPY.overrideLabel}
                {settings ? (
                  <Badge variant={overrideAvailable ? "outline" : "secondary"}>
                    {overrideAvailable
                      ? settings.environment
                      : PLEDGE_SETTINGS_COPY.unavailableBadge}
                  </Badge>
                ) : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {PLEDGE_SETTINGS_COPY.overrideHelp}
              </span>
            </span>
          </label>

          {!overrideAvailable && settings ? (
            <p className="text-xs text-muted-foreground">
              {PLEDGE_SETTINGS_COPY.productionLocked}
            </p>
          ) : null}

          {overrideActive ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
              <span>{PLEDGE_SETTINGS_COPY.activeWarning}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
