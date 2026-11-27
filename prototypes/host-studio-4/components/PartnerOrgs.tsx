"use client";

import React from "react";
import { imageUrlOr } from "@/lib/images/renderable";
import { partnerOrgLabel } from "./studioLogic";
import type { PartnerOrg } from "./types";

interface PartnerOrgsProps {
  orgs: PartnerOrg[];
  /** How many logo marks to show. Names are capped separately, see NAME_LIMIT. */
  max?: number;
  className?: string;
}

const DEFAULT_MAX = 3;

/**
 * The nonprofits behind a cause area, as overlapping marks plus their names.
 *
 * A cause on these screens is a field of work ("scientific research"), which
 * is an intention until you can see whose bank account it is. The logos are
 * the proof, so they are real every.org rows or nothing — an empty list
 * renders NOTHING rather than a placeholder mark, because a grey circle where
 * a charity should be reads as a charity nobody has named.
 *
 * res.cloudinary.com is not on TRUSTED_CDN_DOMAINS, so every logo goes through
 * our proxy — the house rule for any external host, and the thing that keeps
 * every.org out of the referrer chain.
 */
export function PartnerOrgs({ orgs, max = DEFAULT_MAX, className = "" }: PartnerOrgsProps) {
  if (orgs.length === 0) return null;

  const shown = orgs.slice(0, max);

  // The marks are recognition for anyone who knows these logos and decoration
  // for anyone who does not, so the NAMES carry the actual information — and
  // how many of them fit is a function of their length, not a fixed count.
  const label = partnerOrgLabel(orgs.map((o) => o.name));

  return (
    <div data-partner-orgs className={`flex items-center gap-2 ${className}`}>
      <span className="flex flex-shrink-0 items-center -space-x-1.5">
        {shown.map((o) => (
          // eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim.
          <img
            key={o.url}
            src={imageUrlOr(o.logoUrl, "")}
            alt=""
            data-partner-logo={o.name}
            title={o.name}
            loading="lazy"
            // White plate under every mark: these are brand logos drawn for a
            // light background, and several are transparent PNGs that vanish
            // into the dark canvas without one. A ring, not a border, so the
            // plate size does not change between themes.
            className="h-6 w-6 rounded-full bg-white object-contain p-[3px] ring-1 ring-black/10 dark:ring-white/15"
          />
        ))}
      </span>
      <span className="min-w-0 truncate text-[11px] leading-tight text-gray-500 dark:text-gray-400">
        {label}
      </span>
    </div>
  );
}
