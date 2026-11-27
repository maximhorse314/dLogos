import { imageUrlOr, unwrapProxiedImage } from "@/lib/images/renderable";

/**
 * How an organization's every.org logo is resolved, in ONE place.
 *
 * It began as a private helper inside `NominationBeneficiaryCard`. It has two consumers now --
 * the fan-facing card and the admin picker that assigns the organization -- and the rule below
 * is an honesty rule rather than a styling detail, so a second copy of it is a second place for
 * it to be forgotten.
 *
 * NEVER `imageUrlOr`'s default fallback for an empty input, which is
 * `/images/podcast_banner.png`: an organization with no logo would then wear podcast artwork,
 * which is worse than initials because it is a different entity's picture. The empty fallback
 * also covers malformed URLs. An old proxied logo is unwrapped before it is upsized.
 */
export function organizationLogoUrl(imageUrl: string | null | undefined): string | null {
  const sized = upsizeEveryOrgLogoUrl(imageUrl ? unwrapProxiedImage(imageUrl) : imageUrl);
  return sized ? imageUrlOr(sized, "") || null : null;
}

/**
 * every.org SERVES ITS LOGOS AT 24px, AND THAT IS A QUARTER OF WHAT THIS UI ASKS FOR.
 *
 * Both the search and the details endpoints build `logoUrl` from a Cloudinary transform whose
 * size segment is `c_lfill,w_24,h_24,dpr_2` — 48 real pixels. The beneficiary card draws its
 * mark at ~92px CSS, so a retina screen wants ~184, and every stored logo has been rendering
 * upscaled and soft. Cloudinary derives on request, so raising the segment is free: verified
 * live that `w_192,h_192` on the Against Malaria Foundation's own id returns 200 (8,214 bytes
 * against 1,188 at w_24).
 *
 * Only the `w_<n>,h_<n>` pair inside a `c_lfill` segment is touched, and only on the every.org
 * Cloudinary account. A URL that is not that shape is returned VERBATIM — rewriting an unknown
 * host's path is how you turn a working image into a 404, and this helper sits on the path that
 * decides whether the card shows a logo or initials.
 */
export function upsizeEveryOrgLogoUrl(
  imageUrl: string | null | undefined,
  targetPx = ORGANIZATION_LOGO_TARGET_PX
): string | null {
  const url = imageUrl?.trim();
  if (!url) return null;
  if (!url.includes("res.cloudinary.com/everydotorg/")) return url;

  return url.replace(
    /(c_lfill,)w_(\d+),h_(\d+)/,
    (whole, prefix: string, width: string, height: string) =>
      Number(width) >= targetPx || width !== height
        ? whole
        : `${prefix}w_${targetPx},h_${targetPx}`
  );
}

/** The card's mark is ~92px CSS; this covers it at 2x without asking Cloudinary for a poster. */
export const ORGANIZATION_LOGO_TARGET_PX = 192;

/** Up to two initials, for an organization with no usable logo. */
export function organizationInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/**
 * WHAT AN ORGANIZATION IS CALLED ON A PAGE, in one place, for the same reason the logo resolver
 * is: the fallback is a rule, not a formatting choice.
 *
 * `name` is the legal name off the EIN record and stays untouched by the editor; `display_name`
 * is the admin's retitling, and it wins wherever a human reads the row. It does NOT win in the
 * consent preimage or in a remittance — those name the legal entity, which is why the override
 * is a separate column rather than an editable `name`.
 *
 * A row read from a database that has not applied `20260818090000` has no `display_name` at all,
 * which lands on the same branch as "no override set".
 */
export function organizationDisplayName(organization: {
  name: string;
  display_name?: string | null;
}): string {
  return organization.display_name?.trim() || organization.name;
}

/**
 * The curated links, filtered to what is safe to put in an `href`.
 *
 * The admin PATCH route already rejects a non-http(s) scheme, but this runs on whatever the row
 * holds — including rows written before that route existed and anything a future writer adds —
 * and the consumer is an anchor on a fan-facing page. A bad entry is dropped rather than
 * rendered inert, so nothing on the card is a link that does nothing when clicked.
 */
export function organizationLinks(
  socialLinks: ReadonlyArray<{ name?: unknown; url?: unknown }> | null | undefined
): Array<{ name: string; url: string }> {
  if (!Array.isArray(socialLinks)) return [];

  return socialLinks.flatMap((link) => {
    const name = typeof link?.name === "string" ? link.name.trim() : "";
    const url = typeof link?.url === "string" ? link.url.trim() : "";
    if (!name || !/^https?:\/\//i.test(url)) return [];
    return [{ name, url }];
  });
}

/**
 * The EIN as the IRS prints it: two digits, a hyphen, seven.
 *
 * The directory stores it however every.org handed it over -- usually digits only, sometimes
 * already hyphenated -- and the trust row is the one place a fan cross-checks the number
 * against a public register, so it has to render in the shape that register uses. Anything
 * that is not nine digits is returned VERBATIM rather than reshaped: a malformed EIN that
 * still says what the row holds is honest, and one padded into the right shape is a forgery.
 */
export function formatOrganizationEin(ein: string | null | undefined): string | null {
  const raw = ein?.trim();
  if (!raw) return null;

  const digits = raw.replace(/\D/g, "");
  return digits.length === 9 ? `${digits.slice(0, 2)}-${digits.slice(2)}` : raw;
}

/**
 * THE CAUSE WINDOW'S PHOTOGRAPH.
 *
 * `verified_organizations.backdrop_image_url` (migration `20260818100000`), admin-uploaded through
 * the organization editor's backdrop slot. It is CURATED-ONLY and usually empty -- every.org has
 * nothing to fill it with that is worth 222px of the card, and enrichment is forbidden from
 * trying -- so a null answer is the COMMON case and the card paints its violet gradient instead.
 * That is the DESIGNED state, not a placeholder: the comp specifies the gradient as the no-image
 * degradation, and no text ever sits on the window, so a missing photo costs the card a photo and
 * nothing else. A row read from a database that has not applied the migration lands on the same
 * branch, because the column is simply not there.
 *
 * The URL goes through the SAME resolver the logo does, and for the same reason -- an https URL
 * (our storage or a curated one) goes straight to next/image and an old proxied one is unwrapped.
 * The empty fallback covers a malformed URL, which would otherwise map to podcast artwork: a
 * stranger's podcast cover behind this organization's mark is worse than the gradient by a
 * distance.
 *
 * The seam is a function rather than a property read at the call site so there is one place that
 * decides what a broken URL means.
 */
export function organizationBackdropUrl(organization: {
  /** Required only so this is not a weak type: every organization row carries one. */
  id: string;
  backdrop_image_url?: string | null;
}): string | null {
  const url = organization.backdrop_image_url ?? null;
  return url ? imageUrlOr(url, "") || null : null;
}
