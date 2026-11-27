"use client";

import { useMemo, useState } from "react";
import type { VerifiedOrganization } from "@/interfaces/pledge";
import {
  organizationDisplayName,
  organizationInitials,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";

/**
 * CHOOSING THE ORGANIZATION AN ASSIGNMENT NAMES, in one component.
 *
 * `PledgeBeneficiariesPane` held this as a bare `<select>` over the eligible subset of the admin
 * organization list. The inline control on the nomination page's Pledges section needs the same
 * decision, and a second implementation of "which organizations may be assigned" is how the two
 * surfaces end up offering different sets -- so the eligibility rule, the search and the row are
 * here and both surfaces render them.
 *
 * ELIGIBILITY IS NOT COSMETIC. The resolver refuses an assignment whose organization is not
 * active AND 501(c)(3)-verified, and it answers the fan with the same "not accepting pledges yet"
 * it uses for an unconfigured nomination. Offering an ineligible organization would let an
 * operator make an assignment that reads as done and leaves pledging off with no visible reason.
 *
 * IT IS A LIST, NOT A COMBOBOX. The verified directory is small enough to render, and a control
 * that hides its options behind a query cannot answer "what can I pick" -- which is the question
 * an operator setting a beneficiary for the first time actually has.
 */

export function filterEligibleOrganizations(
  organizations: readonly VerifiedOrganization[]
): VerifiedOrganization[] {
  return organizations.filter(
    (organization) => organization.is_active && organization.is_501c3_verified
  );
}

/**
 * Matched on what an operator has in front of them: a name, an EIN copied off a filing, or the
 * every.org slug from a profile URL. Never on the description, which turns a two-letter query
 * into "everything".
 *
 * BOTH NAMES are matched, because after the editor shipped an operator may only ever have seen
 * the curated `display_name` ("Malaria Consortium") while the row's legal `name` is the one off
 * the EIN filing — searching one and storing the other is how a directory stops finding its own
 * rows.
 */
export function matchesOrganizationQuery(
  organization: VerifiedOrganization,
  query: string
): boolean {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return true;

  return [
    organization.name,
    organization.display_name,
    organization.ein,
    organization.every_org_slug,
  ].some((value) =>
    value?.toLocaleLowerCase().includes(term)
  );
}

/** The eligible organizations matching a query, in the order the directory returned them. */
export function searchEligibleOrganizations(
  organizations: readonly VerifiedOrganization[],
  query: string
): VerifiedOrganization[] {
  return filterEligibleOrganizations(organizations).filter((organization) =>
    matchesOrganizationQuery(organization, query)
  );
}

export interface BeneficiaryOrganizationPickerProps {
  /** The WHOLE admin directory. Eligibility is applied here so both surfaces apply it once. */
  organizations: readonly VerifiedOrganization[];
  /** The selected organization's id, or empty for none. */
  value: string | null;
  onChange: (organizationId: string) => void;
  /** The element whose text names this control, for the listbox's accessible name. */
  labelledBy?: string;
  disabled?: boolean;
  className?: string;
}

export function BeneficiaryOrganizationPicker({
  organizations,
  value,
  onChange,
  labelledBy,
  disabled = false,
  className = "",
}: BeneficiaryOrganizationPickerProps) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => searchEligibleOrganizations(organizations, query),
    [organizations, query]
  );

  return (
    <div className={`space-y-2 ${className}`} data-organization-picker>
      <input
        type="search"
        value={query}
        disabled={disabled}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search organizations"
        placeholder="Search by name or EIN"
        className="h-9 w-full rounded-md border border-[#342249]/15 bg-white px-3 text-sm outline-none placeholder:text-gray-400 focus:border-dld-violet dark:border-white/15 dark:bg-white/[0.04]"
      />

      <div
        role="listbox"
        aria-labelledby={labelledBy}
        className="max-h-72 overflow-y-auto rounded-md border border-[#342249]/10 dark:border-white/10"
      >
        {results.map((organization) => {
          const logo = organizationLogoUrl(organization.image_url);
          const selected = organization.id === value;

          return (
            <button
              key={organization.id}
              type="button"
              role="option"
              aria-selected={selected}
              disabled={disabled}
              onClick={() => onChange(organization.id)}
              className={`flex w-full items-start gap-3 border-b border-[#342249]/[0.06] px-3 py-2 text-left last:border-b-0 hover:bg-dld-violet/[0.06] dark:border-white/[0.06] ${
                selected ? "bg-dld-violet/10" : ""
              }`}
            >
              <span className="flex h-8 w-8 flex-none items-center justify-center overflow-hidden rounded-md border border-[#342249]/10 bg-white dark:border-white/10">
                {logo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={logo}
                    alt={`${organizationDisplayName(organization)} logo`}
                    loading="lazy"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="text-[11px] font-semibold text-gray-500 dark:text-gray-400"
                  >
                    {organizationInitials(organizationDisplayName(organization))}
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                  {organizationDisplayName(organization)}
                </span>
                {/*
                  * The mission, on the row where the choice is actually made.
                  *
                  * An admin picking a beneficiary is deciding which cause a fan's money reaches,
                  * and a list of names and nine-digit EINs does not carry that. Two lines rather
                  * than one, and clamped rather than truncated, because every.org's descriptions
                  * run to a sentence or two and a single ellipsed line rarely reaches the noun
                  * that distinguishes one charity from another.
                  *
                  * Rendered only when present: an organization whose description never arrived
                  * shows nothing here, which is the true answer. Search deliberately still does
                  * not read this text — see `matchesOrganizationQuery` above.
                  */}
                {organization.display_description ? (
                  <span className="mt-0.5 block line-clamp-2 text-xs leading-snug text-gray-500 dark:text-gray-400">
                    {organization.display_description}
                  </span>
                ) : null}
                {/*
                  * The legal name appears here only when it is NOT the one above. An assignment
                  * names an EIN-registered entity, and an operator who curated a short display
                  * name still has to be able to confirm which filing they are pointing at.
                  */}
                {organization.ein || organizationDisplayName(organization) !== organization.name ? (
                  <span className="mt-0.5 block truncate text-[11px] text-gray-400 dark:text-gray-500">
                    {organizationDisplayName(organization) !== organization.name ? organization.name : null}
                    {organization.ein && organizationDisplayName(organization) !== organization.name ? " • " : null}
                    {organization.ein ? `EIN ${organization.ein}` : null}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}

        {/* No placeholder row: an empty result is the true answer to what was typed. */}
        {results.length === 0 && (
          <p className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">
            No verified organization matches that.
          </p>
        )}
      </div>
    </div>
  );
}
