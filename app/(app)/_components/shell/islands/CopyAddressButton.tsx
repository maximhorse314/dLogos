"use client";

import { useState, type ReactNode } from "react";

/** The mobile menu header's wallet address: tap to copy (production MobileMenu). */
export function CopyAddressButton({ address, icon, children }: { address: string; icon: ReactNode; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch (err) {
          console.error("Failed to copy address:", err);
        }
      }}
      className="text-sm text-muted-foreground font-mono hover:text-foreground transition-colors duration-200 flex items-center gap-1 group"
      title="Click to copy address"
    >
      {copied ? "Copied!" : children}
      {icon}
    </button>
  );
}
