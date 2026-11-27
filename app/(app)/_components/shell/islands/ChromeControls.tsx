"use client";

import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { CheckIcon } from "@radix-ui/react-icons";
import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { FlowLinkHere } from "@/app/_shared/islands/FlowLinkHere";
import { openChromeDialog, type ChromeDialog } from "./chromeDialogBus";

/**
 * The signed-in bars' small moving parts. Labels, icons and classes arrive from
 * the server; these only carry the click.
 */

export function OpenDialogButton({
  dialog,
  children,
  ...rest
}: { dialog: ChromeDialog; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button type="button" {...rest} onClick={() => openChromeDialog(dialog)}>
      {children}
    </button>
  );
}

/** Light ⇄ dark. Both icons are server-rendered and swapped by the `dark:`
 *  variant, so there's no theme-dependent render and no hydration mismatch. */
export function ThemeToggleButton({ className, children }: { className: string; children: ReactNode }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      className={className}
      title="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {children}
    </button>
  );
}

/** Labels the primary purple CTA cycles through, one per minute (TopNavbar). */
const CTA_LABELS = ["Start a Nomination", "Create an Episode", "Vote for a Guest"] as const;

/**
 * The top bar's primary CTA → the App Router nominate flow, with this page as
 * its return path (production opens the Pages engage modal in place): a link
 * (`FlowLinkHere`), so a tap shows the shell's pending bar.
 */
export function RotatingNominateCta({ className }: { className: string }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setIndex((i) => (i + 1) % CTA_LABELS.length), 60_000);
    return () => clearInterval(id);
  }, []);

  return (
    <FlowLinkHere className={className}>
      {/* The atoms Button's inner wrapper (components/ui/atoms/button/Button.tsx). */}
      <span className="relative z-10 flex items-center justify-center gap-2">{CTA_LABELS[index]}</span>
    </FlowLinkHere>
  );
}

/**
 * Sign out, App Router edition of `hooks/useLogout` (which needs next/router).
 * Forwards its ref and props so a Radix `DropdownMenuItem asChild` can wrap it.
 * After the identity cookie is cleared, the viewer is read again (the signed-out
 * chrome) and the page refreshes.
 */
export const SignOutButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function SignOutButton({ onClick, children, ...rest }, ref) {
    const router = useRouter();
    const [pending, setPending] = useState(false);

    const handleClick = async (e: MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (pending) return;
      setPending(true);
      try {
        const { signOutViewer } = await import("./signOut");
        await signOutViewer();
      } finally {
        setPending(false);
        refreshPage(router, { shell: true });
      }
    };

    return (
      <button type="button" ref={ref} {...rest} onClick={handleClick} aria-busy={pending || undefined}>
        {children}
      </button>
    );
  },
);

/** The mobile menu's Light / Dark rows, each with a check on the active one. */
export function ThemeChoiceButton({
  value,
  className,
  children,
}: {
  value: "light" | "dark";
  className: string;
  children: ReactNode;
}) {
  const { theme, setTheme } = useTheme();
  return (
    <button type="button" className={className} onClick={() => setTheme(value)}>
      {children}
      {theme === value && <CheckIcon className="ml-auto h-4 w-4" />}
    </button>
  );
}
