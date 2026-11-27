import { useState } from "react";
import { toast } from "sonner";
import { useWebPeopleSearch } from "@/hooks/queries/useWebPeopleSearch";
import { useCreateNomineeFromWeb } from "@/hooks/queries/useCreateNomineeFromWeb";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import type { PersonRow as NomineeProfile } from "@/services/profiles";
import type { UserIdentity } from "@/interfaces/petition";
import { WebPersonCard } from "./WebPersonCard";
import { WEB_SEARCH_LIMIT_MESSAGE } from "@/lib/people-search/webSearchBudget";

import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";
export interface WebPeopleResultsProps {
  /** Raw input text; the hook normalizes it. */
  query: string;
  /** Surface-computed gating (Tasks 9/10 own the rules). */
  enabled: boolean;
  surface: "engage_picker" | "search_overlay" | "admin_hosts";
  /** Fires with the created/picked profile as a nomination identity. */
  onResolved: (identity: UserIdentity) => void;
}

/** Two-letter uppercase initials from a display name. */
function initialsFor(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return initials || "?";
}

/** An existing-dLogos candidate row — mirrors WebPersonCard's avatar + name
 *  layout but renders the profile's own image/initials, and clicking the row
 *  resolves straight to that profile (no create). */
function ExistingProfileRow({
  profile,
  onClick,
}: {
  profile: NomineeProfile;
  onClick: () => void;
}) {
  const displayName =
    [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
    profile.slug;
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left hover:bg-gray-50 dark:hover:bg-[#1f1f1f] transition-colors"
    >
      <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk flex items-center justify-center text-xs font-semibold flex-shrink-0 overflow-hidden">
        <span>{initialsFor(displayName)}</span>
        {profile.image_url && (
          <Image
            src={imageUrlOr(profile.image_url)}
            alt={displayName}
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
        <div className="flex items-baseline gap-2">
          <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] truncate">
            {displayName}
          </p>
          {profile.x_handle && (
            <span className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
              {profile.x_handle}
            </span>
          )}
        </div>
        {profile.bio && (
          <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
            {profile.bio}
          </p>
        )}
      </div>
    </button>
  );
}

/** The ONE shared "From the web" section, mounted by both the engage picker
 *  and the search overlay. Owns the web-search query, the create-nominee
 *  mutation, and the candidate-picker state ("Already on dLogos — is this
 *  them?"). Web search must never break the host surface: on error it renders
 *  nothing. */
export function WebPeopleResults({
  query,
  enabled,
  surface,
  onResolved,
}: WebPeopleResultsProps) {
  const search = useWebPeopleSearch(query, { enabled, surface });
  const create = useCreateNomineeFromWeb();
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<{
    person: CachedWebPerson;
    existing: NomineeProfile[];
  } | null>(null);

  // `discovery_source` lands on UserIdentity in Task 9; type the return as an
  // intersection so tsc stays clean until the field is declared upstream.
  const toIdentity = (
    p: NomineeProfile,
  ): UserIdentity & { discovery_source?: "web_search" } => ({
    id: p.id,
    slug: p.slug,
    // display name — matches TestVotePicker's handleClick convention
    first_name: [p.first_name, p.last_name].filter(Boolean).join(" "),
    bio: p.bio || "",
    image_url: p.image_url || "",
    x_handle: p.x_handle || "",
    discovery_source: "web_search",
  });

  const handleSelect = (person: CachedWebPerson, force = false) => {
    if (!search.data) return;
    setCreatingKey(person.person_key);
    create.mutate(
      {
        search_id: search.data.search_id,
        person_key: person.person_key,
        force,
        surface,
      },
      {
        onSuccess: (data) => {
          if (data.existing_candidates?.length) {
            setCandidates({ person, existing: data.existing_candidates });
          } else if (data.profile) {
            setCandidates(null);
            onResolved(toIdentity(data.profile));
          }
        },
        onError: () =>
          toast.error("Couldn't add that person right now — please try again."),
        onSettled: () => setCreatingKey(null),
      },
    );
  };

  const people = search.data?.people ?? [];
  const isSearching = search.isFetching && !search.data;

  // Nothing to show yet: not enabled and no cached data.
  if (!enabled && !search.data) return null;
  // The session's web searches are spent: say so once, rather than vanish.
  if (search.limited) {
    return (
      <p className="px-3 py-2 text-xs text-gray-500 dark:text-[#7e7287]" role="status">
        {WEB_SEARCH_LIMIT_MESSAGE}
      </p>
    );
  }
  // Web search must never break the host surface: on error, render nothing.
  if (search.isError) return null;
  // Nothing fetched and nothing in flight — render nothing.
  if (!isSearching && !search.data && !candidates) return null;

  // A COMPLETED search with zero matches says so instead of vanishing — a
  // silently disappearing "searching…" reads as breakage, not as "no results".
  const searchedEmpty = !isSearching && !!search.data && people.length === 0 && !candidates;

  return (
    <div>
      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2 flex items-center gap-2">
        From the web
        {search.isFetching && (
          <span className="ml-1 text-[10px] normal-case font-normal tracking-normal text-gray-400 dark:text-[#635a6e]">
            searching…
          </span>
        )}
      </h3>

      {/* Loading — two pulse rows, ported from #1599. */}
      {isSearching && (
        <div className="space-y-3 px-3 py-2">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-[#251d3a] animate-pulse" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-1/3 bg-gray-100 dark:bg-[#251d3a] rounded animate-pulse" />
                <div className="h-2.5 w-2/3 bg-gray-100 dark:bg-[#251d3a] rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Completed search, nobody found. */}
      {searchedEmpty && (
        <p className="px-3 py-2 text-xs text-gray-500 dark:text-[#7e7287]">
          Couldn&apos;t find anyone on the web for &ldquo;{search.data?.query}&rdquo;.
        </p>
      )}

      {/* Candidate picker — an existing dLogos profile may already be this
          person; let the user pick one or create new. */}
      {candidates ? (
        <div className="space-y-1">
          <p className="px-3 py-2 text-xs text-gray-500 dark:text-[#7e7287]">
            Already on dLogos — is this them?
          </p>
          {candidates.existing.map((existing) => (
            <ExistingProfileRow
              key={existing.id}
              profile={existing}
              onClick={() => {
                setCandidates(null);
                onResolved(toIdentity(existing));
              }}
            />
          ))}
          <button
            type="button"
            onClick={() => handleSelect(candidates.person, true)}
            disabled={creatingKey === candidates.person.person_key}
            className="w-full px-3 py-2 text-left text-sm font-medium text-dld-goldInk hover:bg-gray-50 dark:hover:bg-[#1f1f1f] rounded-lg transition-colors disabled:opacity-50"
          >
            No — create new profile
          </button>
        </div>
      ) : (
        people.length > 0 && (
          <div className="space-y-1">
            {people.map((person) => (
              <WebPersonCard
                key={person.person_key}
                person={person}
                onSelect={() => handleSelect(person)}
                isCreating={creatingKey === person.person_key}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}

export default WebPeopleResults;
