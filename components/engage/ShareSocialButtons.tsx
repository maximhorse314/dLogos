import React from "react";
import { Check, Copy, Share } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { useShare, type ShareTarget } from "@/hooks/useShare";
import type { ShareSurface, SharePlatform } from "@/hooks/useShare";

type ShareButtonSize = "sm" | "lg";

interface ShareSocialButtonsProps {
  /** What is being shared — routed to the right `share_v1:*` event by the chokepoint. */
  target: ShareTarget;
  /** Where the share fired from (PostHog `surface`). */
  surface: ShareSurface;
  /** Canonical URL being shared (Copy / Facebook / native all use this). */
  shareUrl: string;
  /**
   * Pre-composed share message. If it contains `shareUrl`, the URL is stripped
   * out before handing the bare text to the chokepoint (which appends the URL
   * itself per platform).
   */
  shareText: string;
  /** Optional caller hook fired alongside the share (analytics already handled by the chokepoint). */
  onShare?: (platform: SharePlatform) => void;
  /**
   * When true, render a label under each icon. Pair with a grid `className` for
   * the screenshot-style layout.
   */
  withLabels?: boolean;
  /**
   * Icon size. `sm` = 40px buttons (modal/inline use, default).
   * `lg` = 56px buttons (standalone share section).
   */
  size?: ShareButtonSize;
  /** Wrapper layout overrides (defaults to centered icon row). */
  className?: string;
}

const SIZE_CLASSES: Record<ShareButtonSize, { btn: string; icon: string; label: string; gap: string }> = {
  sm: {
    btn: "w-10 h-10",
    icon: "w-4 h-4",
    label: "text-xs",
    gap: "gap-1.5",
  },
  lg: {
    btn: "w-14 h-14",
    icon: "w-6 h-6",
    label: "text-sm",
    gap: "gap-2",
  },
};

interface ButtonShellProps {
  label: string;
  withLabels: boolean;
  size: ShareButtonSize;
  children: React.ReactNode;
}

function ButtonShell({ label, withLabels, size, children }: ButtonShellProps) {
  if (!withLabels) return <>{children}</>;
  const sz = SIZE_CLASSES[size];
  return (
    <div className={`flex flex-col items-center ${sz.gap}`}>
      {children}
      <span className={`${sz.label} text-gray-600 dark:text-gray-400 text-center leading-tight`}>
        {label}
      </span>
    </div>
  );
}

export function ShareSocialButtons({
  target,
  surface,
  shareUrl,
  shareText,
  onShare,
  withLabels = false,
  size = "sm",
  className,
}: ShareSocialButtonsProps) {
  const sz = SIZE_CLASSES[size];

  const { share, copied, canNativeShare } = useShare({
    target,
    surface,
    url: shareUrl,
    text: shareText.includes(shareUrl) ? shareText.replace(shareUrl, "").trim() : shareText,
  });

  const handleCopyLink = async () => {
    await share("copy_link");
    onShare?.("copy_link");
  };

  const handleNativeShare = async () => {
    await share("native");
    onShare?.("native");
  };

  const handleInstagram = async () => {
    await share("instagram");
    onShare?.("instagram");
  };

  const handleWhatsApp = async () => {
    await share("whatsapp");
    onShare?.("whatsapp");
  };

  const handleFacebook = async () => {
    await share("facebook");
    onShare?.("facebook");
  };

  const handleX = async () => {
    await share("x");
    onShare?.("x");
  };

  return (
    <div
      className={
        className ?? "flex items-center justify-center gap-2"
      }
    >
      {/* Copy */}
      <ButtonShell label="Copy link" withLabels={withLabels} size={size}>
        <button
          type="button"
          onClick={handleCopyLink}
          className={`flex items-center justify-center ${sz.btn} rounded-full transition-all ${
            copied
              ? "bg-green-500 text-white"
              : "bg-dld-violet text-white hover:bg-dld-violet/90"
          }`}
          aria-label="Copy link"
        >
          {copied ? <Check className={sz.icon} /> : <Copy className={sz.icon} />}
        </button>
      </ButtonShell>

      {/* Native share — only if available */}
      {canNativeShare && (
        <ButtonShell label="Share" withLabels={withLabels} size={size}>
          <button
            type="button"
            onClick={handleNativeShare}
            className={`flex items-center justify-center ${sz.btn} rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors`}
            aria-label="Share"
          >
            <Share className={sz.icon} />
          </button>
        </ButtonShell>
      )}

      {/* Instagram — opens Instagram in a new tab; share text is pre-copied
          so the user can paste it once they pick a destination in-app. */}
      <ButtonShell label="Instagram" withLabels={withLabels} size={size}>
        <button
          type="button"
          onClick={handleInstagram}
          className={`flex items-center justify-center ${sz.btn} rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity`}
          aria-label="Share on Instagram"
        >
          <Icon variant="instagram" className={`${sz.icon} text-white`} />
        </button>
      </ButtonShell>

      {/* WhatsApp */}
      <ButtonShell label="WhatsApp" withLabels={withLabels} size={size}>
        <button
          type="button"
          onClick={handleWhatsApp}
          className={`flex items-center justify-center ${sz.btn} rounded-full bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors`}
          aria-label="Share on WhatsApp"
        >
          <Icon variant="whatsapp" className={`${sz.icon} text-white`} />
        </button>
      </ButtonShell>

      {/* Facebook */}
      <ButtonShell label="Facebook" withLabels={withLabels} size={size}>
        <button
          type="button"
          onClick={handleFacebook}
          className={`flex items-center justify-center ${sz.btn} rounded-full bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors`}
          aria-label="Share on Facebook"
        >
          <Icon variant="facebook" className={`${sz.icon} text-white`} />
        </button>
      </ButtonShell>

      {/* X — outlined in dark mode so the black fill doesn't disappear into
          the modal/page background. */}
      <ButtonShell label="X" withLabels={withLabels} size={size}>
        <button
          type="button"
          onClick={handleX}
          className={`flex items-center justify-center ${sz.btn} rounded-full bg-black text-white border border-gray-300 dark:border-white/40 hover:bg-gray-800 transition-colors`}
          aria-label="Share on X"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            className={sz.icon}
          >
            <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
          </svg>
        </button>
      </ButtonShell>
    </div>
  );
}
