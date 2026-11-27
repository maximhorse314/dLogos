import { ArrowUpRight, BadgeCheck, Maximize2 } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { stripMarkdown } from "@/utils/stripMarkdown";
import { formatCents } from "@/lib/pledging/shared";
import {
  formatOrganizationEin,
  organizationBackdropUrl,
  organizationDisplayName,
  organizationInitials,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY, beneficiaryChosenByLabel } from "@/lib/nomination/nominationPledgeCopy";
import type { CauseRow } from "../../../_lib/pledgeCauses";
import { CauseSheetTrigger } from "./CauseSheet";
import { causeDescriptionParagraphs } from "./causeDescription";
import s from "./pledges.module.css";

/**
 * A cause's row head and its detail, rendered on the server and handed to CauseLedger.
 * The head sits inside a <button>, so it is spans only (phrasing content).
 *
 * EVERY OPEN DETAIL HAS THE SAME HEIGHT, whatever the cause has: the media box is a fixed
 * ratio, the mission reserves 2 lines, and the meta line and both trust lines are always
 * there (empty when there is nothing to say). The rotation swaps which cause is open; if one
 * detail were shorter, the page would move under the reader. `data-cause-line` marks the four
 * lines so a test can hold this. (One cause has no meta line, but one cause never rotates.)
 */

function LogoMark({ name, url, large = false }: { name: string; url: string | null; large?: boolean }) {
  return (
    <span className={large ? `${s.logo} ${s.logoLarge}` : s.logo}>
      <span className={s.logoInitials} aria-hidden>
        {organizationInitials(name)}
      </span>
      {/* `unoptimized`: the logo is the last image this page asks for, so under the Vercel
          Firewall's limit on /_next/image (50 per 10 s then; 200 since 2026-11-05) it drew the 429 and AvatarPhoto dropped
          it for the initials. It is a few KB and already comes through our image proxy. */}
      {url ? (
        <AvatarPhoto src={url} alt="" fill sizes={large ? "72px" : "42px"} loading="lazy" unoptimized className={s.logoImg} />
      ) : null}
    </span>
  );
}

export function CauseHead({
  row,
  speakerName,
  showName,
}: {
  row: CauseRow;
  speakerName?: string | null;
  showName?: string | null;
}) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  const chosenBy = chosenByOf(row);
  return (
    <span className={s.head}>
      <LogoMark name={name} url={organizationLogoUrl(organization.image_url)} />
      <span className={s.headText}>
        <span className={s.causeName}>{name}</span>
        <span className={s.causeChosen}>{beneficiaryChosenByLabel(chosenBy, { speakerName, showName })}</span>
      </span>
      {row.amount.kind === "total" ? (
        <span className={s.causeAmount}>{formatCents(row.amount.cents)}</span>
      ) : row.amount.kind === "first" ? (
        <span className={s.causeFirst}>{COPY.causeFirst}</span>
      ) : null}
    </span>
  );
}

function chosenByOf(row: CauseRow) {
  return row.beneficiary.chosen_by ?? (row.beneficiary.set_by_role === "podcaster" ? "show" : "dlogos");
}

/** The cover window: the backdrop photo (or the gradient plate) with the round logo on it. */
function CauseMedia({ row, sizes, eager = false }: { row: CauseRow; sizes: string; eager?: boolean }) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  const backdrop = organizationBackdropUrl(organization);
  return (
    <span className={s.media}>
      <span className={s.plate}>
        <LogoMark name={name} url={organizationLogoUrl(organization.image_url)} large />
      </span>
      {backdrop ? (
        <AvatarPhoto src={backdrop} alt="" fill sizes={sizes} loading={eager ? "eager" : "lazy"} className={s.mediaImg} />
      ) : null}
    </span>
  );
}

function CauseTrust({ row }: { row: CauseRow }) {
  const organization = row.beneficiary.organization;
  const ein = formatOrganizationEin(organization.ein);
  const registration = ein ? COPY.beneficiaryRegistration(ein) : null;
  return (
    <div className={s.trust}>
      <span data-cause-line className={s.trustLine} title={registration ?? undefined}>
        {registration ? (
          <>
            <BadgeCheck aria-hidden className={s.einIcon} />
            <span className={s.einText}>{registration}</span>
          </>
        ) : null}
      </span>
      <span data-cause-line className={s.trustLine}>
        {organization.website_url ? (
          <a href={organization.website_url} target="_blank" rel="noopener noreferrer" className={s.website}>
            {COPY.websiteLabel}
            <ArrowUpRight aria-hidden className={s.websiteIcon} />
          </a>
        ) : null}
      </span>
    </div>
  );
}

function causeMeta(row: CauseRow): string | null {
  return row.amount.kind === "total"
    ? COPY.causeBackers(row.amount.backers)
    : row.amount.kind === "first"
      ? COPY.causeNoPledges
      : null;
}

/**
 * The whole cause, read in its sheet: the cover, who chose it, the full description in its
 * paragraphs, then the same backer and trust lines as the card.
 */
function CauseSheetBody({
  row,
  speakerName,
  showName,
}: {
  row: CauseRow;
  speakerName?: string | null;
  showName?: string | null;
}) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  const paragraphs = causeDescriptionParagraphs(organization);
  const meta = causeMeta(row);
  return (
    <>
      <CauseMedia row={row} sizes="(min-width: 640px) 448px, 100vw" eager />
      <h2 className={s.sheetName}>{name}</h2>
      <p className={s.sheetChosen}>{beneficiaryChosenByLabel(chosenByOf(row), { speakerName, showName })}</p>
      {paragraphs.map((paragraph, index) => (
        <p key={index} className={s.sheetMission}>
          {paragraph}
        </p>
      ))}
      {meta ? <p className={s.sheetMeta}>{meta}</p> : null}
      <CauseTrust row={row} />
    </>
  );
}

export function CauseDetail({
  row,
  speakerName,
  showName,
}: {
  row: CauseRow;
  speakerName?: string | null;
  showName?: string | null;
}) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  // Stored descriptions can carry markdown (some were written by an LLM research prompt).
  const mission = stripMarkdown(organization.display_description) || stripMarkdown(organization.long_description);
  const meta = causeMeta(row);

  return (
    <div className={s.causeDetail}>
      {/* The cover and the clamped mission open the whole cause. Spans only: they sit in a button. */}
      <CauseSheetTrigger
        label={COPY.causeAbout(name)}
        preview={
          <>
            <span className={s.mediaWrap}>
              <CauseMedia row={row} sizes="(min-width: 768px) 360px, 90vw" />
              <span className={s.readMore} aria-hidden>
                {COPY.causeReadMore}
                <Maximize2 className={s.readMoreIcon} />
              </span>
            </span>
            <span data-cause-line className={s.mission} aria-hidden={mission ? undefined : true}>
              {mission}
            </span>
          </>
        }
      >
        <CauseSheetBody row={row} speakerName={speakerName} showName={showName} />
      </CauseSheetTrigger>
      {row.amount.kind === "hidden" ? null : (
        <p data-cause-line className={s.causeMeta} aria-hidden={meta ? undefined : true}>
          {meta}
        </p>
      )}
      <CauseTrust row={row} />
    </div>
  );
}
