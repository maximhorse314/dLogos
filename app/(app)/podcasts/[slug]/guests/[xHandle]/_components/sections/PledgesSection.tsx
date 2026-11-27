import { ChevronDown, HandHeart, Lock } from "lucide-react";
import { formatCents } from "@/lib/pledging/shared";
import { toPledgeLeaderboard, type PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { HOW_PLEDGING_WORKS, PLEDGE_CHARGE_CONDITION_SHORT, PLEDGE_NOT_DEDUCTIBLE_SENTENCE } from "@/lib/pledging/copy";
import { organizationDisplayName } from "@/lib/pledging/organizationLogo";
import { BACKING_FILL_PLEDGE_HERO } from "@/lib/nomination/backingButtonFill";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import type { LiveSectionProps, SectionProps } from "../../_lib/sectionTypes";
import { buildCauseRows } from "../../_lib/pledgeCauses";
import { hrefWith } from "@/app/_shared/lib/urlState";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { FanStack, type Fan } from "@/app/_shared/primitives/FanStack";
import { CauseLedger } from "./pledges/CauseLedger";
import { CauseDetail, CauseHead } from "./pledges/causeParts";
import { EmptyBoardActivity, LatestPledges } from "./pledges/LatestPledges";
import s from "./pledges/pledges.module.css";

/**
 * The Pledges section: the ledger (docs/archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md).
 *
 * Money on the left (the total, the backers, the latest pledges, the gold button); the causes
 * on the right as rows, each with its own pledged total, one open at a time with a line that
 * fills beside it. The card is a container, so its layout follows its own width (two columns
 * from 760px), not the viewport. The goal rail and "Next milestone" are gone: the sign card
 * beside this section carries the goal (spec L4).
 */

const EMPTY_STATS = { total_amount_cents: 0, pledge_count: 0, unique_backers: 0, private_backer_count: 0 };

export async function PledgesSection({ model }: LiveSectionProps) {
  // `pledgeCtaReady`: host gate + the show takes pledges + a podcast id and a
  // nominee profile id, exactly when the Pages route mounts the section.
  if (!model.pledgeReady) return null;

  const [pledging, beneficiary, totals, tally] = await Promise.all([
    model.data.pledging(),
    model.data.beneficiary(),
    model.data.pledgeTotalsByCause(),
    model.data.tally(),
  ]);

  // bigints arrive as strings.
  const statsRow = tally.pledgeStats as Record<string, number | string | null> | null;
  const stats = statsRow
    ? {
        total_amount_cents: Number(statsRow.total_amount_cents ?? 0),
        pledge_count: Number(statsRow.pledge_count ?? 0),
        unique_backers: Number(statsRow.unique_backers ?? 0),
        private_backer_count: Number(statsRow.private_backer_count ?? 0),
      }
    : EMPTY_STATS;
  // The loader returns null when the pledging read failed.
  const isError = pledging === null;
  const board = toPledgeLeaderboard((pledging?.board ?? []) as PledgeLeaderboardRow[]);
  const privateBackerCount = Math.max(0, stats.private_backer_count);
  const allBackersPrivate = stats.unique_backers > 0 && privateBackerCount >= stats.unique_backers;
  const hasBackers = stats.unique_backers > 0;

  const fans: Fan[] = [
    ...board.entries.map((entry) => ({
      id: entry.backer_id ?? `${entry.rank}-${entry.first_pledged_at}`,
      name: entry.display_name,
      imageUrl: entry.avatar_url,
      amountCents: entry.total_amount_cents,
    })),
    ...Array.from({ length: privateBackerCount }, (_, index) => ({ id: `private-${index}`, name: "", isPrivate: true })),
  ];

  const cause = beneficiary as PublicBeneficiaryListResponse | null;
  // Every cause the fan can pick, primary first. An older payload without the list is one.
  const causes = cause ? (cause.beneficiaries?.length ? cause.beneficiaries : [cause]) : [];
  // A failed pledge read shows no money anywhere, so the causes show none either. The backer
  // count lets the rows refuse "Be the first" when money exists outside every listed cause.
  const rows = buildCauseRows(causes, isError ? null : totals, stats.unique_backers);
  const subtitle =
    model.subtitleFor("pledges") ||
    (causes.length > 1
      ? COPY.subtitleManyCauses(causes.length)
      : causes.length === 1
        ? COPY.subtitleWithBeneficiary(organizationDisplayName(causes[0].organization))
        : COPY.subtitle);
  const seeAllHref = hrefWith(model, "supporters", { tab: "pledging" });
  const total = formatCents(stats.total_amount_cents);

  return (
    <SectionShell title={model.titleFor("pledges") || COPY.title} subtitle={subtitle} intrinsicSize="auto 760px">
      <div className={s.shell}>
        <div className={rows.length ? s.card : `${s.card} ${s.cardSolo}`}>
          <div className={s.top}>
            {isError ? (
              <p className={s.readFailed}>{COPY.readFailed}</p>
            ) : hasBackers ? (
              <>
                <p className={s.total}>
                  <span className={s.currency}>{total.slice(0, 1)}</span>
                  {total.slice(1)}
                </p>
                <div className={s.backers}>
                  <FanStack
                    fans={fans}
                    size={38}
                    max={7}
                    totalCount={stats.unique_backers}
                    gapColor="var(--pledge-surface)"
                    ariaLabel={COPY.backerStackLabel}
                  />
                  <p className={s.backersText}>
                    {COPY.pledgedByLead} <span className={s.strong}>{COPY.backerCountLabel(stats.unique_backers)}</span>
                    {privateBackerCount > 0 ? (
                      <>
                        {", "}
                        {COPY.privateBackerTail(privateBackerCount)}
                      </>
                    ) : null}
                  </p>
                </div>
              </>
            ) : (
              <>
                <p className={s.emptyHeadline}>{COPY.emptyHeadline}</p>
                <p className={s.emptyLead}>{COPY.emptyLead(model.nomineeName || "this guest")}</p>
              </>
            )}
          </div>

          {rows.length ? (
            <div className={s.ledgerCol}>
              <CauseLedger
                label={COPY.ledgerLabel}
                footer={rows.length > 1 ? COPY.beneficiaryPickLead : null}
                pauseLabel={COPY.ledgerPause}
                playLabel={COPY.ledgerPlay}
                rows={rows.map((row) => ({
                  id: row.id,
                  head: <CauseHead row={row} speakerName={model.nomineeName} showName={model.podcastName} />,
                  detail: <CauseDetail row={row} speakerName={model.nomineeName} showName={model.podcastName} />,
                }))}
              />
            </div>
          ) : null}

          <div className={s.cta}>
            <SiteLink href={model.flowCtx.flowHrefs.pledge} className={`${s.pledgeButton} ${BACKING_FILL_PLEDGE_HERO}`}>
              <HandHeart aria-hidden className={s.pledgeIcon} />
              {COPY.cta}
            </SiteLink>
            <p className={s.chargeNote}>
              <Lock aria-hidden className={s.chargeIcon} />
              <span>{PLEDGE_CHARGE_CONDITION_SHORT}</span>
            </p>
            <details className={s.how}>
              <summary className={s.howSummary}>
                {COPY.disclosureToggle}
                <ChevronDown aria-hidden className={s.howChevron} />
              </summary>
              <div className={s.howBody}>
                <ul className={s.howList}>
                  {HOW_PLEDGING_WORKS.map((line) => (
                    <li key={line} className={s.howItem}>
                      <span aria-hidden className={s.howBullet}>
                        &bull;
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <p className={s.howNote}>{PLEDGE_NOT_DEDUCTIBLE_SENTENCE}</p>
              </div>
            </details>
          </div>

          <div className={s.latestCol}>
            {isError ? null : hasBackers ? (
              board.entries.length ? (
                <LatestPledges entries={board.entries} seeAllHref={seeAllHref} />
              ) : allBackersPrivate ? (
                <p className={s.allPrivate}>{COPY.allPrivate(stats.unique_backers)}</p>
              ) : null
            ) : (
              // The section is a live hole: it renders once these reads land too, no inner boundary.
              <EmptyBoardActivity model={model} />
            )}
          </div>
        </div>
      </div>
    </SectionShell>
  );
}
