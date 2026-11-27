import Link from "next/link";
import type { NotificationRow as NotificationRowType } from "interfaces/notification";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { formatCents } from "@/lib/pledging/shared";
import { renderCopy, subjectNames } from "./notificationCopy";
import type { RenderedAmount } from "./notificationCopy";
import { treatmentFor } from "./notificationTreatments";
import { NotificationMark } from "./NotificationMark";
import s from "@/app/(app)/notifications/_components/notifications.module.css";

interface Props {
  notification: NotificationRowType;
  onClick: (n: NotificationRowType) => void;
}

const AMOUNT_CLASS: Record<RenderedAmount["tone"], string> = {
  gold: s.amountGold,
  sky: s.amountSky,
  violet: s.amountViolet,
  "muted-struck": s.amountMuted,
};

/**
 * The lead line with the subject's name in bold.
 *
 * Split on the FIRST occurrence only. The emphasis is a name that appears once
 * in a sentence written around it, and splitting on every occurrence would bold
 * a coincidence — "Candace" inside "Candace Owens on Candace" — which reads as a
 * rendering fault rather than as emphasis.
 */
function LeadLine({ lead, emphasis }: { lead: string; emphasis: string | null }) {
  if (!emphasis) return <>{lead}</>;
  const at = lead.indexOf(emphasis);
  if (at < 0) return <>{lead}</>;
  return (
    <>
      {lead.slice(0, at)}
      <b className={s.leadName}>{emphasis}</b>
      {lead.slice(at + emphasis.length)}
    </>
  );
}

function amountText(amount: RenderedAmount): string {
  if (typeof amount.cents === "number") return formatCents(amount.cents);
  return amount.label ?? "";
}

export function NotificationRow({ notification, onClick }: Props) {
  const copy = renderCopy(notification, notification.assets);
  const treatment = treatmentFor(notification.type);
  const names = subjectNames(notification);

  const rowClass = [s.row, notification.read ? "" : s.unread, treatment.dim ? s.dim : ""]
    .filter(Boolean)
    .join(" ");

  const inner = (
    <div className={rowClass}>
      <NotificationMark
        treatment={treatment}
        nomineeName={names.nominee}
        podcastName={names.podcast}
        assets={notification.assets}
      />

      <div className={s.text}>
        <p className={s.lead}>
          <LeadLine lead={copy.lead} emphasis={copy.emphasis} />
        </p>
        {copy.detail && <p className={s.detail}>{copy.detail}</p>}
        {copy.action && (
          <div className={s.actionRow}>
            {/*
             * THE TASK, MADE VISIBLE — and deliberately a `span`, not a second
             * link.
             *
             * The two rows that carry an action are the two that name a TASK
             * rather than report a fact, and their action goes to exactly where
             * the row already goes (`renderCopy` builds both from one href, and
             * a test pins that they are equal). So a nested `<Link>` would add
             * no destination while nesting an anchor inside an anchor — invalid
             * HTML that browsers repair by closing the outer one early, which
             * would cut the row's own link region in half.
             *
             * The row is the control; this is the affordance that stops a reader
             * having to discover the row is clickable.
             */}
            <span className={s.actionBtn}>{copy.action.label}</span>
          </div>
        )}
      </div>

      <div className={s.rail}>
        {copy.amount && (
          <span className={`${s.amount} ${AMOUNT_CLASS[copy.amount.tone]}`}>
            {amountText(copy.amount)}
          </span>
        )}
        {/*
         * THE HOUSE TIME ATOM, not `date-fns` directly, for two reasons that
         * both matter here. Its format is the app's ("23 min ago", "2h ago")
         * rather than `formatDistanceToNow`'s "about 23 minutes ago", which is
         * the difference between fitting the narrow rail at 390px and squeezing
         * the sentence beside it. And it MOUNT-GATES the read: `formatRelativeTime`
         * calls `new Date()`, so a clock read during render is the g116 class the
         * moment anything gives this route SSR. Free protection for a route that
         * does not have it today and might.
         */}
        <TimeAgoDisplay timestamp={notification.created_at} className={s.time} />
        {notification.read ? (
          <span className={s.dotSpacer} aria-hidden />
        ) : (
          <span className={s.dot} aria-label="unread" />
        )}
      </div>
    </div>
  );

  const handleClick = () => onClick(notification);

  /**
   * The accessible name is the DERIVED sentence, not the visual arrangement: a
   * screen reader hears "You pledged $10 for Dario Amodei on All-In. Nothing is
   * charged until the episode is published." rather than a lead, a rail figure
   * and a muted line read as three fragments.
   */
  return copy.href ? (
    <Link href={copy.href} onClick={handleClick} className={s.rowLink} aria-label={copy.title}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={handleClick} className={s.rowLink} aria-label={copy.title}>
      {inner}
    </button>
  );
}

export default NotificationRow;
