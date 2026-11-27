"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Facebook,
  Github,
  Globe,
  Instagram,
  Linkedin,
  Twitter,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import {
  formatOrganizationEin,
  organizationBackdropUrl,
  organizationDisplayName,
  organizationInitials,
  organizationLinks,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";
import type { NominationBeneficiary } from "@/components/podcast/pledging/useNominationBeneficiary";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/components/nomination/nominationPledgeCopy";

/**
 * THE CAUSE COLUMN of the Pledges register (AR-5).
 *
 * The composition is the approved comp's, and every part of it is a rule rather than a
 * decoration:
 *
 * IMAGERY LIVES IN ITS OWN WINDOW. charity:water and Kickstarter both set type on clean ground
 * BESIDE the picture, never over it, so the window needs no scrim and no blur and the photo
 * stays a photo. Nothing here can render illegibly because a backdrop came back dark.
 *
 * THE LOGO PLATE STRADDLES THE SEAM, which is every.org's pattern: the mark bridges the window
 * and the copy, so one object ties the two halves together and the identity reads before the
 * name does.
 *
 * THE EIN IS THE TRUST ANCHOR. A sceptical fan checks a registration number, so it sits on its
 * own row under a hairline with the seal beside it, next to who chose this organization.
 *
 * WHAT IS DELIBERATELY ABSENT: the old "Receives the earmarked portion if the episode is
 * confirmed" line. That is the MECHANISM, and the mechanism has exactly one home -- the
 * section's How-pledging-works disclosure, which renders `HOW_PLEDGING_WORKS` in full. A card
 * that restates it is a second copy waiting to drift.
 *
 * ABSENCE IS NOT A CLAIM. The caller renders this only when the read is READY. The hook
 * separates "no beneficiary is assigned" from "the read did not complete" for a reason worth
 * repeating here: the section must never tell a fan on a dropped connection that someone
 * else's nomination is closed to pledges. So neither of those states renders anything at all.
 */

export interface NominationBeneficiaryCardProps {
  beneficiary: NominationBeneficiary;
  className?: string;
  /**
   * A dLogos admin's way to change this assignment without leaving the page.
   *
   * PASSED IN RATHER THAN BUILT HERE, and the card stays fan-facing as a result: it renders
   * whatever the section decides an admin may do, and a reader who is not one is handed nothing
   * to render. The copy that comes with it is OPERATOR copy and deliberately does not join
   * `nominationPledgeCopy`'s register, which is the fan's.
   */
  adminControl?: ReactNode;
}

/**
 * THE PHOTOGRAPH THE WINDOW FALLS BACK TO, and it is a real photograph rather than a colour.
 *
 * Founder ruling, 2026-08-19: this window is never empty. An organization that has a curated
 * `backdrop_image_url` shows it; every other one shows this. The default lives HERE, at the
 * render, and deliberately not in the column -- writing it into `verified_organizations` would
 * make every unfilled row claim a photograph it does not have, and an admin looking at the
 * image editor could no longer tell a filled slot from an empty one.
 *
 * Nature, and nothing but: no people, no text, no landmark, nothing that could read as a
 * particular organization's own picture of its own work. That is the whole constraint on
 * replacing it.
 *
 * PROVENANCE. "Dense forest reflects in calm lake" by Alex Lian (@alxlian),
 * https://unsplash.com/photos/dense-forest-reflects-in-calm-lake-TnjXonCZJX0
 * Free to use under the Unsplash License (commercial use, no attribution required); the
 * attribution above is kept because knowing where an asset came from is how the next person
 * checks that. Source `photo-1780840883393-5bf3c4ccce32` at w=2000, encoded
 * `cwebp -q 82 -sharp_yuv -resize 1800 0` -> 1800x1200, 149KB.
 *
 * NOTE FOR ANYONE SWAPPING IT: several Unsplash results for calm-forest searches are
 * Unsplash+ (a paid licence, served from plus.unsplash.com under `premium_photo-`). Those are
 * NOT usable here. Check the licence line on the photo page reads "Free to use under the
 * Unsplash License" before downloading anything.
 */
export const DEFAULT_BENEFICIARY_BACKDROP = "/images/pledging/default-beneficiary-backdrop.webp";

/**
 * The window behind the mark.
 *
 * NO ARCH. The comp's earlier round crowned this with a 90px arch and the approved one does
 * not: a flat 16px window sits under a round plate without the two shapes arguing.
 *
 * THE WINDOW ALWAYS HOLDS A PHOTOGRAPH. It used to settle on the violet gradient whenever
 * `backdrop_image_url` was null, which is most organizations, so the card's largest surface
 * was routinely a flat block of colour. The gradient is now strictly the FLOOR: it is what
 * shows through while an image decodes and behind a transparent one, never the resting state.
 *
 * TWO WAYS TO REACH THE DEFAULT, and they are one line because they mean the same thing to a
 * reader -- no curated photograph (`organizationBackdropUrl` answered null), or a curated one
 * that did not load. A remote URL that 404s used to leave the window empty; it now lands on
 * the same photograph as an organization that never had one.
 *
 * THE LOCAL ASSET IS NEVER PUT THROUGH AN IMAGE RESOLVER. `imageUrl` arrives already resolved by
 * `organizationBackdropUrl` (https passes through, an old proxied URL is unwrapped), and this
 * constant is a "/"-rooted same-origin path that must reach the browser untouched. Handing it
 * to `imageUrlOr` or an avatar resolver is the g66/g67 mistake: those map a value that
 * is not an absolute remote URL onto a bucket, and the window would render podcast artwork.
 */
function CauseWindow({ imageUrl }: { imageUrl: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const failed = !!imageUrl && failedSrc === imageUrl;

  const src = imageUrl && !failed ? imageUrl : DEFAULT_BENEFICIARY_BACKDROP;

  return (
    <div className="relative mx-5 h-[222px] shrink-0 overflow-hidden rounded-2xl bg-[linear-gradient(160deg,#5b41d6_0%,#33206b_45%,#251633_100%)] outline outline-1 -outline-offset-1 outline-black/10 sm:mx-5">
      <Image
        src={src}
        alt=""
        aria-hidden
        fill
        /* Full card width, capped: the window is 222px tall and never wider than
           the column, so an every.org hero at its native size is pure waste. */
        sizes="(min-width: 640px) 600px, 100vw"
        loading="lazy"
        /* Only a REMOTE url can fail into the default. The default failing sets the same flag
           and re-renders the same src, so there is no loop and no third state to design. */
        onError={() => setFailedSrc(imageUrl ?? null)}
        className="object-cover"
      />
    </div>
  );
}

/**
 * The mark on its paper plate, seated ON the seam (half over the window, half over the copy).
 *
 * INITIALS ARE A DESIGNED STATE, not a hole: the plate keeps its gold hairline and the letters
 * sit in gold ink, so an organization with no logo still reads as an organization.
 */
function OrganizationMark({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const failed = !!imageUrl && failedSrc === imageUrl;

  return (
    <span className="relative -mt-8 block h-16 w-16 rounded-full bg-[#fffdf9] shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_0_0_4px_#fffdf9,0_1px_2px_rgba(37,22,51,0.12),0_10px_24px_rgba(37,22,51,0.14)] dark:bg-[#171122] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_0_0_4px_#171122,0_10px_24px_rgba(0,0,0,0.5)]">
      {imageUrl && !failed ? (
        <Image
          src={imageUrl}
          alt={`${name} logo`}
          fill
          sizes="64px"
          loading="lazy"
          onError={() => setFailedSrc(imageUrl ?? null)}
          /* CONTAIN, NOT COVER. every.org serves square icons but the directory also holds
             wordmarks, and a circular plate cropping one is the card misrepresenting a mark
             somebody else owns. The padding is what keeps a contained logo off the hairline. */
          className="rounded-full object-contain p-1.5"
        />
      ) : (
        <span
          aria-label={name}
          className="absolute inset-0 flex items-center justify-center rounded-full font-author text-[17px] font-bold tracking-[0.04em] text-[#947845] shadow-[inset_0_0_0_1px_#e3bd6a] dark:text-[#e3bd6a]"
        >
          {organizationInitials(name)}
        </span>
      )}
    </span>
  );
}

/**
 * How many curated links the card will draw.
 *
 * The editor accepts up to twelve, and twelve chips under a mission is a linkfarm — which is the
 * opposite of what this card is for. The first few are the ones an admin puts first.
 */
const MAX_RENDERED_LINKS = 4;

/**
 * The glyph beside a link's label, matched on the name an admin typed.
 *
 * A GLOBE IS THE FALLBACK, never a guess: an unrecognised label gets the generic mark rather
 * than the nearest-looking brand, because wearing the wrong platform's icon is a claim about
 * where the link goes.
 */
function linkGlyph(name: string): LucideIcon {
  const key = name.trim().toLowerCase();
  if (key === "x" || key.includes("twitter")) return Twitter;
  if (key.includes("linkedin")) return Linkedin;
  if (key.includes("youtube")) return Youtube;
  if (key.includes("instagram")) return Instagram;
  if (key.includes("facebook")) return Facebook;
  if (key.includes("github")) return Github;
  return Globe;
}

/**
 * WHERE A FAN GOES TO CHECK THE ORGANIZATION OUT, and nothing more than that.
 *
 * The card's job is trust, so a link row helps only as long as it stays quiet: hairline chips,
 * one wrapping row, a small glyph each. `rel="noopener noreferrer"` because these are
 * third-party destinations an admin typed, and `organizationLinks` has already dropped anything
 * that is not http(s) — a `javascript:` chip would be a stored-XSS hole on a page where someone
 * is about to spend money.
 *
 * Rendered only when there is something to render: an empty row of nothing is a layout artifact
 * that says the card is broken.
 */
function OrganizationLinkRow({ links }: { links: Array<{ name: string; url: string }> }) {
  if (links.length === 0) return null;

  return (
    <div className="mb-6 mt-4 flex flex-wrap gap-2">
      {links.slice(0, MAX_RENDERED_LINKS).map((link) => {
        const Glyph = linkGlyph(link.name);
        return (
          <a
            key={`${link.name}-${link.url}`}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#342249]/[0.22] px-3 py-[5px] text-[11.5px] font-semibold tracking-[0.02em] text-[#6f677e] transition-colors duration-300 hover:border-[#342249]/40 hover:text-[#251633] dark:border-white/20 dark:text-gray-400 dark:hover:border-white/40 dark:hover:text-white"
          >
            <Glyph className="h-3 w-3 shrink-0" aria-hidden />
            {link.name}
          </a>
        );
      })}
    </div>
  );
}

/** The gold check seal beside the registration line. Drawn rather than imported: it is one ring
 *  and one tick at 14px, and it has to ink itself in gold in both themes. */
function TrustSeal() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="shrink-0">
      <circle cx="7" cy="7" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M4.4 7.2l1.8 1.8 3.4-3.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function NominationBeneficiaryCard({
  beneficiary,
  className = "",
  adminControl,
}: NominationBeneficiaryCardProps) {
  const organization = beneficiary.organization;
  const logo = organizationLogoUrl(organization.image_url);
  const backdrop = organizationBackdropUrl(organization);
  // The admin's presentation name where a human reads it. `name` — the frozen legal name — is
  // still what the consent step names, and that difference is deliberate.
  const displayName = organizationDisplayName(organization);
  /**
   * TWO LINES, NOT ONE, and they are different objects: `display_description` is the mission
   * (the admin's one-sentence answer to what this organization is for) and `long_description`
   * is the supporting paragraph under it. The comp asks for both, at different scales.
   *
   * A row carrying only the long one still gets a mission line rather than an empty slot, which
   * is the old behaviour and the only sane fallback.
   */
  const mission = organization.display_description?.trim() || organization.long_description?.trim() || "";
  const about =
    organization.display_description?.trim() && organization.long_description?.trim() !== mission
      ? organization.long_description?.trim() || ""
      : "";
  // The website first, under a label rather than a bare URL — it is the destination a fan is most
  // likely to want, and the one link field the directory has always had. It goes through the same
  // http(s) filter as the curated ones: the column is free text and predates any validation.
  const links = organizationLinks([
    { name: "Website", url: organization.website_url },
    ...(organization.social_links ?? []),
  ]);
  const ein = formatOrganizationEin(organization.ein);
  const provenance =
    beneficiary.set_by_role === "podcaster"
      ? COPY.beneficiaryByShow
      : COPY.beneficiaryByAdmin;

  return (
    <div
      data-pledge-beneficiary
      className={`flex h-full min-w-0 flex-col pb-7 pt-5 sm:pb-7 sm:pt-5 ${className}`}
    >
      <CauseWindow imageUrl={backdrop} />

      <div className="relative min-w-0 px-6 sm:px-[34px]">
        <OrganizationMark name={displayName} imageUrl={logo} />

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6f677e] dark:text-gray-400">
          {COPY.beneficiaryEyebrow}
        </p>
        <h3 className="mt-2 max-w-[16ch] font-author text-[26px] font-bold leading-[1.08] tracking-[-0.02em] text-[#251633] dark:text-white sm:text-[30px] lg:text-[34px]">
          {displayName}
        </h3>
        {mission ? (
          <p className="mt-3.5 max-w-[30ch] font-author text-[19px] leading-[1.4] tracking-[-0.01em] text-[#251633] dark:text-gray-100">
            {mission}
          </p>
        ) : null}
        {about ? (
          <p className="mt-2.5 max-w-[46ch] text-[14px] leading-[1.6] text-[#6f677e] dark:text-gray-400">
            {about}
          </p>
        ) : null}
        <OrganizationLinkRow links={links} />
      </div>

      {/* The trust row sits at the FOOT of the column whatever the copy above it does, so the
          registration always lands in the same place on every nomination. */}
      <div className="mx-6 mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[#342249]/10 pt-[18px] dark:border-white/10 sm:mx-[34px]">
        {ein ? (
          <span className="inline-flex items-center gap-[7px] text-[12px] text-[#6f677e] dark:text-gray-400">
            <span className="text-[#947845] dark:text-[#e3bd6a]">
              <TrustSeal />
            </span>
            <span className="tabular-nums">{COPY.beneficiaryRegistration(ein)}</span>
          </span>
        ) : (
          <span />
        )}
        <span className="inline-flex items-center rounded-full border border-[#342249]/[0.22] bg-[#fbf6f0]/60 px-3.5 py-[5px] text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#6f677e] dark:border-white/20 dark:bg-white/[0.04] dark:text-gray-400">
          {provenance}
        </span>
      </div>

      {adminControl ? (
        <div className="mx-6 mt-4 border-t border-[#342249]/10 pt-4 dark:border-white/10 sm:mx-[34px]">
          {adminControl}
        </div>
      ) : null}
    </div>
  );
}
