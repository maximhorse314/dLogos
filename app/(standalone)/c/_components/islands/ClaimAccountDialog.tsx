"use client";

import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import s from "../catalyst.module.css";

/** What a visitor signed in as someone else can do on an invite (`ClaimBar`). */
export interface AccountChoice {
  /**
   * `switch`: sign out here, then sign in with X as the invited handle.
   * `link`: while nobody has signed in as that handle, link it to the signed-in account
   * (the settings' "connect X" flow); signing in instead stays on offer.
   */
  kind: "switch" | "link";
  /** Who they are signed in as (an X handle or an email), when we know. */
  who: string | null;
  /** Back from X signed in as this handle rather than the invited one. */
  cameBackAs: string | null;
  /** The X handle their account holds now, which linking replaces. */
  replaces: string | null;
}

interface ClaimAccountDialogProps {
  choice: AccountChoice | null;
  /** The invited `@handle`. */
  handle: string;
  /** The page root (`.root`): a portal to <body> would leave the page's tokens undefined. */
  container: HTMLElement | null;
  busy: boolean;
  xMark: ReactNode;
  onSwitch: () => void;
  onLink: () => void;
  onClose: () => void;
}

/**
 * Signed in as someone else on a catalyst's invite: the claim would act for that account,
 * so the page asks first. Radix Dialog underneath (focus trapped, Escape closes).
 */
export function ClaimAccountDialog({ choice, handle, container, busy, xMark, onSwitch, onLink, onClose }: ClaimAccountDialogProps) {
  if (!choice) return null;
  const { kind, who, cameBackAs, replaces } = choice;
  const account = who ?? "this account";
  const lead = cameBackAs
    ? `You're signed in with X as ${cameBackAs}.`
    : who
      ? `You're signed in as ${who}.`
      : "You're signed in with another account.";
  const replacing = kind === "link" && replaces && replaces !== handle.toLowerCase() ? replaces : null;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal container={container ?? undefined}>
        <Dialog.Overlay className={s.dialogOverlay} />
        <Dialog.Content className={s.dialog}>
          <Dialog.Title className={s.dialogTitle}>This page is for {handle}</Dialog.Title>
          <Dialog.Description className={s.dialogText}>
            {lead}{" "}
            {kind === "link"
              ? `Link ${handle} to your account and champion it with X. Nothing posts without you.`
              : `To champion it, sign in with X as ${handle}. We'll sign you out of ${account} first.`}
          </Dialog.Description>
          {replacing && (
            <p className={s.dialogText}>
              Your account is linked to {replacing} now. Linking {handle} replaces it.
            </p>
          )}
          <div className={s.dialogActions}>
            {kind === "link" ? (
              <>
                <button type="button" className={s.btn} onClick={onLink} disabled={busy}>
                  {xMark}
                  Link {handle} and champion it
                </button>
                <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={onSwitch} disabled={busy}>
                  Sign in as {handle} instead
                </button>
              </>
            ) : (
              <button type="button" className={s.btn} onClick={onSwitch} disabled={busy}>
                {xMark}
                Sign in as {handle}
              </button>
            )}
          </div>
          <p className={s.barFine}>
            When X asks, sign in as {handle}.
            {kind === "link" ? ` Signing in instead signs you out of ${account}.` : ""}{" "}
            <SiteLink href="/">Back to home</SiteLink>
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
