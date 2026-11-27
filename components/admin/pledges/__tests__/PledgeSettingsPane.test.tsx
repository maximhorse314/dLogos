jest.mock("@/hooks/usePledges", () => ({
  useAdminPledgeSettings: jest.fn(),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast as sonnerToast } from "sonner";
import { useAdminPledgeSettings } from "@/hooks/usePledges";
import {
  PLEDGE_SETTINGS_COPY,
  PledgeSettingsPane,
} from "@/components/admin/pledges/PledgeSettingsPane";

const mockSettings = useAdminPledgeSettings as jest.MockedFunction<typeof useAdminPledgeSettings>;
const setOverride = jest.fn();
const setDefaultOrganization = jest.fn();
const setSavingEnabled = jest.fn();
const setEnabledByDefault = jest.fn();

function withSettings(
  settings: {
    environment: string;
    beneficiary_freeze_override: boolean;
    beneficiary_freeze_override_available: boolean;
    default_organization_id?: string | null;
    pledge_saving_enabled?: boolean;
    pledge_charging_enabled?: boolean;
    pledge_enabled_by_default?: boolean;
    default_organization?: {
      id: string;
      name: string;
      ein: string | null;
      eligible: boolean;
    } | null;
  } | null,
  extra: { error?: unknown; isLoading?: boolean } = {}
) {
  mockSettings.mockReturnValue({
    settings: settings
      ? {
          // The global default is not this pane's concern -- it is rendered by the
          // beneficiaries pane -- but it is part of the settings shape, so the
          // fixture carries it rather than the type being widened to hide it.
          default_organization_id: null,
          default_organization: null,
          pledge_saving_enabled: false,
          pledge_charging_enabled: false,
          pledge_enabled_by_default: false,
          ...settings,
        }
      : null,
    isLoading: extra.isLoading ?? false,
    error: (extra.error as never) ?? null,
    setBeneficiaryFreezeOverride: setOverride,
    setDefaultOrganization: setDefaultOrganization,
    setSavingEnabled,
    setEnabledByDefault,
  });
}

const SWITCH = { name: PLEDGE_SETTINGS_COPY.overrideLabel };

describe("PledgeSettingsPane", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setOverride.mockImplementation(async (enabled: boolean) => ({
      environment: "testnet",
      beneficiary_freeze_override: enabled,
      beneficiary_freeze_override_available: true,
    }));
  });

  it("turns the override on and off again on a non-production database", async () => {
    const user = userEvent.setup();
    withSettings({
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
    });
    const { rerender } = render(<PledgeSettingsPane />);

    await user.click(screen.getByRole("switch", SWITCH));
    await waitFor(() => expect(setOverride).toHaveBeenCalledWith(true));

    withSettings({
      environment: "testnet",
      beneficiary_freeze_override: true,
      beneficiary_freeze_override_available: true,
    });
    rerender(<PledgeSettingsPane />);

    expect(screen.getByRole("switch", SWITCH)).toBeChecked();
    // While it is on, the pane says what that means for anyone who pledged.
    expect(screen.getByText(PLEDGE_SETTINGS_COPY.activeWarning)).toBeInTheDocument();

    await user.click(screen.getByRole("switch", SWITCH));
    await waitFor(() => expect(setOverride).toHaveBeenLastCalledWith(false));
  });

  /**
   * Production ignores the row in the resolver AND in the trigger, so a live-looking switch
   * would flip, appear to work, and change nothing. The pane states the reason instead.
   */
  it("offers no switch in production, and says why", () => {
    withSettings({
      environment: "production",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: false,
    });
    render(<PledgeSettingsPane />);

    expect(screen.getByRole("switch", SWITCH)).toBeDisabled();
    expect(screen.getByText(PLEDGE_SETTINGS_COPY.productionLocked)).toBeInTheDocument();
    expect(screen.queryByText(PLEDGE_SETTINGS_COPY.activeWarning)).not.toBeInTheDocument();
  });

  /** Unknown reads as LOCKED: an unread or failed settings call is not an unlocked freeze. */
  it("shows the freeze as locked when the settings read failed", () => {
    withSettings(null, { error: new Error("nope") });
    render(<PledgeSettingsPane />);

    expect(screen.getByRole("switch", SWITCH)).not.toBeChecked();
    expect(screen.getByRole("switch", SWITCH)).toBeDisabled();
    expect(screen.queryByText(PLEDGE_SETTINGS_COPY.activeWarning)).not.toBeInTheDocument();
  });

  it("surfaces the route's own refusal verbatim rather than a generic failure", async () => {
    const user = userEvent.setup();
    withSettings({
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
    });
    setOverride.mockRejectedValue(
      new Error(
        "Beneficiary changes on pledged nominations cannot be unlocked in production. The recipient a backer consented to is fixed there; close pledging for the nomination instead."
      )
    );
    render(<PledgeSettingsPane />);

    await user.click(screen.getByRole("switch", SWITCH));

    await waitFor(() =>
      expect(sonnerToast.error).toHaveBeenCalledWith(
        expect.stringMatching(/cannot be unlocked in production/i)
      )
    );
  });

  /** pledge_enabled_by_default (2026-10-12): pledging on every show without its own switch. */
  describe("pledging on by default", () => {
    const DEFAULT = { name: PLEDGE_SETTINGS_COPY.defaultLabel };

    it("turns pledging on by default for every show, in production", async () => {
      const user = userEvent.setup();
      setEnabledByDefault.mockResolvedValue({ pledge_enabled_by_default: true });
      withSettings({
        environment: "production",
        beneficiary_freeze_override: false,
        beneficiary_freeze_override_available: false,
      });
      render(<PledgeSettingsPane />);

      const toggle = screen.getByRole("switch", DEFAULT);
      expect(toggle).not.toBeChecked();
      expect(toggle).toBeEnabled();
      await user.click(toggle);
      await waitFor(() => expect(setEnabledByDefault).toHaveBeenCalledWith(true));
      expect(sonnerToast.success).toHaveBeenCalledWith(PLEDGE_SETTINGS_COPY.defaultOnSaved);
    });

    it("turns it off when it is on", async () => {
      const user = userEvent.setup();
      setEnabledByDefault.mockResolvedValue({ pledge_enabled_by_default: false });
      withSettings({
        environment: "production",
        beneficiary_freeze_override: false,
        beneficiary_freeze_override_available: false,
        pledge_enabled_by_default: true,
      });
      render(<PledgeSettingsPane />);

      const toggle = screen.getByRole("switch", DEFAULT);
      expect(toggle).toBeChecked();
      await user.click(toggle);
      await waitFor(() => expect(setEnabledByDefault).toHaveBeenCalledWith(false));
      expect(sonnerToast.success).toHaveBeenCalledWith(PLEDGE_SETTINGS_COPY.defaultOffSaved);
    });
  });

  describe("taking pledges", () => {
    const SAVING = { name: PLEDGE_SETTINGS_COPY.savingLabel };

    it("turns pledging on in production and says charging stays off", async () => {
      const user = userEvent.setup();
      setSavingEnabled.mockResolvedValue({ pledge_saving_enabled: true, pledge_charging_enabled: false });
      withSettings({
        environment: "production",
        beneficiary_freeze_override: false,
        beneficiary_freeze_override_available: false,
        pledge_saving_enabled: false,
        pledge_charging_enabled: false,
      });
      render(<PledgeSettingsPane />);

      const toggle = screen.getByRole("switch", SAVING);
      expect(toggle).not.toBeChecked();
      expect(toggle).toBeEnabled();
      expect(screen.getByText(PLEDGE_SETTINGS_COPY.chargingOff)).toBeInTheDocument();

      await user.click(toggle);
      await waitFor(() => expect(setSavingEnabled).toHaveBeenCalledWith(true));
      expect(sonnerToast.success).toHaveBeenCalledWith(PLEDGE_SETTINGS_COPY.savingOnSaved);
    });

    it("pauses pledging when it is on", async () => {
      const user = userEvent.setup();
      setSavingEnabled.mockResolvedValue({ pledge_saving_enabled: false, pledge_charging_enabled: false });
      withSettings({
        environment: "production",
        beneficiary_freeze_override: false,
        beneficiary_freeze_override_available: false,
        pledge_saving_enabled: true,
      });
      render(<PledgeSettingsPane />);

      const toggle = screen.getByRole("switch", SAVING);
      expect(toggle).toBeChecked();
      await user.click(toggle);
      await waitFor(() => expect(setSavingEnabled).toHaveBeenCalledWith(false));
      expect(sonnerToast.success).toHaveBeenCalledWith(PLEDGE_SETTINGS_COPY.savingOffSaved);
    });

    it("shows the route's own sentence when the save fails", async () => {
      const user = userEvent.setup();
      setSavingEnabled.mockRejectedValue(new Error("We could not save those pledge settings."));
      withSettings({
        environment: "production",
        beneficiary_freeze_override: false,
        beneficiary_freeze_override_available: false,
      });
      render(<PledgeSettingsPane />);

      await user.click(screen.getByRole("switch", SAVING));
      await waitFor(() =>
        expect(sonnerToast.error).toHaveBeenCalledWith("We could not save those pledge settings.")
      );
    });

    it("never offers the switch while the settings are unread", () => {
      withSettings(null, { isLoading: true });
      render(<PledgeSettingsPane />);
      const toggle = screen.getByRole("switch", SAVING);
      expect(toggle).not.toBeChecked();
      expect(toggle).toBeDisabled();
    });
  });
});
