"use client";

import React from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCurrentAdminProfile, type AdminProfile } from "@/hooks/admin/useCurrentAdminProfile";

const DLOGOS_TARGET = {
  name: "dLogos",
  handle: "@dlogosxyz",
  imageUrl: "/dLogos_logo.svg",
};

export interface PostAsDlogosToggleProps {
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  currentAdmin?: AdminProfile;
  label?: string;
}

export function PostAsDlogosToggle({
  value,
  onChange,
  disabled,
  currentAdmin,
  label = "Post as @dlogosxyz",
}: PostAsDlogosToggleProps) {
  const { profile: hookProfile } = useCurrentAdminProfile();
  const admin = currentAdmin ?? hookProfile;

  const target = value
    ? {
        name: DLOGOS_TARGET.name,
        handle: DLOGOS_TARGET.handle,
        imageUrl: DLOGOS_TARGET.imageUrl,
        initials: "DL",
      }
    : {
        name: admin
          ? [admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.xHandle || "You"
          : "You",
        handle: admin?.xHandle || "(your profile)",
        imageUrl: admin?.imageUrl || null,
        initials:
          (admin?.firstName?.[0] ?? "?").toUpperCase() +
          (admin?.lastName?.[0] ?? "").toUpperCase(),
      };

  return (
    <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-3 gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <Avatar className="w-8 h-8 shrink-0">
          {target.imageUrl ? <AvatarImage src={target.imageUrl} alt="" /> : null}
          <AvatarFallback>{target.initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{label}</p>
          <p className="text-xs text-muted-foreground truncate">
            Will post as <span className="font-medium text-foreground">{target.name}</span>
            {target.handle ? <span className="ml-1">{target.handle}</span> : null}
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
          value ? "bg-emerald-500" : "bg-muted-foreground/30"
        } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
      >
        <span
          className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
            value ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
