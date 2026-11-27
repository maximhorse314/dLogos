import { Check, Copy } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import type { SharePlatform } from "@/hooks/useShare";
import { share, type ShareSpec } from "../../primitives/delegated";

/**
 * The labelled platform grid every inline share section draws — the server copy
 * of `ShareSocialButtons` (`withLabels`, `size="lg"`, the 3-column grid
 * `ShareSectionBody` gives it), for the nomination page's "Share this
 * nomination" and the podcast page's "Share this podcast". Each button is a
 * delegated `share(...)` over the `useShare` chokepoint (the page's ActionHost),
 * so a share can't happen without its `share_v1:*` event. The native-share
 * button is not drawn (it depends on `navigator.share`, known only in the browser).
 */
export function ShareButtonGrid({ spec }: { spec: ShareSpec }) {
  return (
    <div className="grid grid-cols-3 gap-x-10 sm:gap-x-12 gap-y-7">
      <ShareButtonShell label="Copy link">
        <button
          type="button"
          {...share("copy_link", spec)}
          className="group/copy flex items-center justify-center w-14 h-14 rounded-full transition-all bg-dld-violet text-white hover:bg-dld-violet/90 data-[copied=true]:bg-green-500 data-[copied=true]:hover:bg-green-500"
          aria-label="Copy link"
        >
          <Copy className="w-6 h-6 group-data-[copied=true]/copy:hidden" />
          <Check className="w-6 h-6 hidden group-data-[copied=true]/copy:block" />
        </button>
      </ShareButtonShell>
      <SocialButton
        platform="instagram"
        spec={spec}
        label="Instagram"
        ariaLabel="Share on Instagram"
        className="bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity"
      >
        <Icon variant="instagram" className="w-6 h-6 text-white" />
      </SocialButton>
      <SocialButton
        platform="whatsapp"
        spec={spec}
        label="WhatsApp"
        ariaLabel="Share on WhatsApp"
        className="bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors"
      >
        <Icon variant="whatsapp" className="w-6 h-6 text-white" />
      </SocialButton>
      <SocialButton
        platform="facebook"
        spec={spec}
        label="Facebook"
        ariaLabel="Share on Facebook"
        className="bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors"
      >
        <Icon variant="facebook" className="w-6 h-6 text-white" />
      </SocialButton>
      <SocialButton
        platform="x"
        spec={spec}
        label="X"
        ariaLabel="Share on X"
        className="bg-black text-white border border-gray-300 dark:border-white/40 hover:bg-gray-800 transition-colors"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-6 h-6">
          <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
        </svg>
      </SocialButton>
    </div>
  );
}

function ShareButtonShell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      {children}
      <span className="text-sm text-gray-600 dark:text-gray-400 text-center leading-tight">{label}</span>
    </div>
  );
}

function SocialButton({
  platform,
  spec,
  label,
  ariaLabel,
  className,
  children,
}: {
  platform: SharePlatform;
  spec: ShareSpec;
  label: string;
  ariaLabel: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <ShareButtonShell label={label}>
      <button
        type="button"
        {...share(platform, spec)}
        className={`flex items-center justify-center w-14 h-14 rounded-full ${className}`}
        aria-label={ariaLabel}
      >
        {children}
      </button>
    </ShareButtonShell>
  );
}
