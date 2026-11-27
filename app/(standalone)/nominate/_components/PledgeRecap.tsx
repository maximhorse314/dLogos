import { HandHeart } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { initialsOf } from "@/lib/nominate/logic";
import { PLEDGE_TAKEOVER_LINES } from "@/lib/nominate/pledgeLogic";
import s from "./nominate.module.css";

/** The fan's own confirmed pledge, as the recap shows it (`BackingFact`, trimmed). */
export interface PledgeRecapFact {
  amountCents: number;
  organizationName: string | null;
  /** Resolved by the service (`organizationLogoUrl`), or null. */
  organizationLogoUrl: string | null;
}

/**
 * Shape after a pledge: what the fan just pledged and to whom, under the pair chip.
 *
 * The row is always there on `backingComment` (`fact` null draws it empty): the step is a
 * centred column, so a row that appeared only once the viewer part answered would move the
 * whole card. One line, a fixed height; a long cause name ends in an ellipsis and keeps its
 * full name in `title`. Hook-free, so the client island renders it.
 */
export function PledgeRecap({ fact }: { fact: PledgeRecapFact | null }) {
  if (!fact) return <div className={s.pledgeRecap} aria-hidden="true" />;
  const org = fact.organizationName;
  return (
    <p className={`${s.pledgeRecap} ${s.pledgeRecapOn}`} data-testid="pledge-recap">
      <HandHeart size={15} aria-hidden="true" className={s.pledgeRecapIcon} />
      <span className={s.pledgeRecapAmount}>{PLEDGE_TAKEOVER_LINES.recapPledged(fact.amountCents)}</span>
      {org ? (
        <>
          <span className={s.pledgeRecapDot} aria-hidden="true">
            ·
          </span>
          <span className={s.pledgeRecapOrg} title={org}>
            <span className={s.pledgeRecapLogo}>
              {/* The initials under the logo: a logo that fails to load is hidden (`ImageFallbacks`). */}
              <span aria-hidden="true" style={{ gridArea: "1 / 1" }}>
                {initialsOf(org)}
              </span>
              {fact.organizationLogoUrl ? (
                <AvatarPhoto src={fact.organizationLogoUrl} alt="" width={20} height={20} className={s.pledgeRecapLogoImg} style={{ gridArea: "1 / 1" }} />
              ) : null}
            </span>
            <span className={s.pledgeRecapOrgName}>
              <span className="sr-only">to </span>
              {org}
            </span>
          </span>
        </>
      ) : null}
    </p>
  );
}
