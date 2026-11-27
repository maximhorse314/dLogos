"use client";

import {
  Loader2,
  Globe,
  Linkedin,
  Instagram,
  BookOpen,
  Database,
  Github,
  Youtube,
  ExternalLink,
} from "lucide-react";
import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";
import type {
  CachedWebPerson,
  WebPersonPlatform,
} from "@/services/webPeopleSearch/types";

/** Per-platform label + lucide icon for the profile pills. Ported from
 *  PR #1599's SearchOverlay so both surfaces render identical pills. */
const WEB_PLATFORM_META: Record<
  WebPersonPlatform,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  x: { label: "X", icon: Globe },
  linkedin: { label: "LinkedIn", icon: Linkedin },
  instagram: { label: "Instagram", icon: Instagram },
  wikipedia: { label: "Wikipedia", icon: BookOpen },
  wikidata: { label: "Wikidata", icon: Database },
  github: { label: "GitHub", icon: Github },
  youtube: { label: "YouTube", icon: Youtube },
  website: { label: "Website", icon: Globe },
  other: { label: "Link", icon: ExternalLink },
};

/** Two-letter uppercase initials from a display name (fallback avatar). */
function toInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return initials || "?";
}

export interface WebPersonCardProps {
  person: CachedWebPerson;
  onSelect: () => void;
  isCreating: boolean;
  /** When false, profile pills render as static (non-interactive) chips.
   *  Default true — pills open the external profile in a new tab. */
  showProfileLinks?: boolean;
}

/** A single "From the web" search result — production's
 *  `components/engage/WebPersonCard`, copied for the App Router (same markup). The whole card is a button that
 *  fires `onSelect` (create/pick this person); the platform pills are
 *  independent links that stop propagation so a pill click never selects.
 *  While `isCreating`, a spinner overlays the card and it is disabled. */
export function WebPersonCard({
  person,
  onSelect,
  isCreating,
  showProfileLinks = true,
}: WebPersonCardProps) {
  const initials = toInitials(person.name);

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={isCreating}
      aria-busy={isCreating}
      className="group relative w-full flex items-start gap-3 px-3 py-2 rounded-lg text-left hover:bg-gray-50 dark:hover:bg-[#1f1f1f] transition-colors disabled:cursor-not-allowed"
    >
      {/* Avatar — initials gradient fallback with an absolutely-positioned
          proxied image that hides itself on error, revealing the initials. */}
      <div className="person-initials relative w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 overflow-hidden">
        <span>{initials}</span>
        {person.image_url && (
          <Image
            src={imageUrlOr(person.image_url)}
            alt={person.name}
            fill
            sizes="40px"
            className="object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        )}
      </div>

      <div className="flex-1 min-w-0">
        {/* No @handle here: web-search handles are unverified LLM claims until
            creation-time verification runs (see services/profiles createPersonFromWeb). */}
        <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] truncate">
          {person.name}
        </p>
        {person.headline && (
          <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
            {person.headline}
          </p>
        )}
        {person.profiles.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {person.profiles.map((profile, pIdx) => {
              const meta = WEB_PLATFORM_META[profile.platform];
              const Icon = meta.icon;
              const pillClass =
                "inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 dark:bg-[#251d3a] text-xs text-gray-600 dark:text-[#a89dba] transition-colors";
              if (!showProfileLinks) {
                return (
                  <span
                    key={`${profile.url}-${pIdx}`}
                    className={pillClass}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{meta.label}</span>
                  </span>
                );
              }
              return (
                <a
                  key={`${profile.url}-${pIdx}`}
                  href={profile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${pillClass} hover:bg-gray-200 dark:hover:bg-[#303030]`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon className="w-3 h-3" />
                  <span>{meta.label}</span>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {isCreating && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/60 dark:bg-black/50">
          <Loader2 className="w-5 h-5 animate-spin text-dld-goldInk" />
        </div>
      )}
    </button>
  );
}

