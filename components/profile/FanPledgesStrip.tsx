import Link from "next/link";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { useUserPledges } from "@/hooks/usePledges";
import { formatCents } from "@/lib/pledging/shared";
import { pledgeContractStands, pledgeStateLabel } from "@/lib/pledging/pledgeStands";
import e from "@/components/explore-delphi/explore.module.css";
import s from "@/app/(app)/profiles/[slug]/_components/fanProfile.module.css";

/**
 * The fan profile's OWNER-ONLY pledges strip (P6a U8, P6-R3).
 *
 * ## Owner-only, and that is the ruling rather than caution
 *
 * P6-R3 chose option (iii): a fan's pledge history is read from the SELF-SCOPED
 * endpoint and shown to nobody else. It is deliberately NOT added to
 * `get_user_activity_feed`'s public output this phase — that would put a fan's
 * money on a page strangers read, with no per-row privacy signal to honour, and
 * it would mean a 12-arm migration for a column nobody asked for. Public
 * visibility of a named backer happens ONLY through feed rows gated on
 * `pledge_on_leaderboard`, which is a different decision the backer made when
 * they chose to be named.
 *
 * So this component renders NOTHING for a visitor, and nothing for an owner with
 * no pledges. During P6a that is everybody.
 *
 * ## Textually distinct from the legacy petition rows (Friction 5)
 *
 * This page ALSO renders four `USER_ACTIVITY_TYPE_PLEDGE` branches from
 * `get_user_activity_feed`, and those are LEGACY PETITION pledges from
 * `petition_backers` — a different table, a different product era, retired with
 * D14. None of those four branches is touched here. This strip is headed and
 * labelled so the two can never be read as one list: it says "Your pledges",
 * lives under its own section head, and names the show and guest each pledge
 * backs, which a petition row cannot.
 *
 * ## What a row says
 *
 * The amount, the nomination, and a STATE when the pledge no longer stands. This
 * is the fan's own page, so the amount is theirs to see — unlike a public
 * surface, where D7 keeps the breakdown off. No charge date, because charging is
 * off and no date exists to name.
 */
export function FanPledgesStrip({ isProfileOwner }: { isProfileOwner: boolean }) {
  // The hook is keyed on the caller's own token, so it can only ever return the
  // caller's pledges. Gating the CALL as well as the render keeps a visitor's
  // browser from making the request at all.
  const { pledges } = useUserPledges();

  if (!isProfileOwner) return null;
  const rows = pledges ?? [];
  if (rows.length === 0) return null;

  return (
    <section className={e.section} data-fan-pledges>
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle}>{PLEDGE_DISCOVERY_COPY.ownerStripTitle}</h2>
        <Link href="/pledges" className={`${e.btn} ${e.btnGhost}`}>
          {PLEDGE_DISCOVERY_COPY.ownerStripManageLink}
        </Link>
      </div>

      <ul className={s.pledgeList}>
        {rows.map((p) => {
          const stands = pledgeContractStands(p);
          const state = pledgeStateLabel(p.status, p.conditional_status);
          return (
            <li key={p.id} className={s.pledgeRow}>
              <Link
                href={`/pledges/${p.id}`}
                className={s.pledgeRowLink}
                data-pledge-stands={stands ? "true" : "false"}
              >
                <span className={s.pledgeAmount}>{formatCents(p.total_amount_cents)}</span>
                <span className={s.pledgeTarget}>
                  {p.guest_name ? `${p.guest_name} on ${p.podcast_name}` : p.podcast_name}
                </span>
                {/* A LABEL, never a silently missing row. A pledge that lapsed or
                    was revoked still belongs on the fan's own page -- it is part
                    of their record -- and it says which. */}
                {state ? <span className={s.pledgeState}>{state}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
