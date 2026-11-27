import type { NotificationRow as NotificationRowType } from "@/interfaces/notification";
import { formatCents } from "@/lib/pledging/shared";
import { renderCopy, subjectNames, type RenderedAmount } from "@/lib/notifications/notificationCopy";
import { treatmentFor } from "@/lib/notifications/notificationTreatments";
import { formatRelativeTime } from "@/utils/utils";
import s from "./notifications.module.css";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { NotificationMark } from "./NotificationMark";

const AMOUNT_CLASS: Record<RenderedAmount["tone"], string> = {
  gold: s.amountGold,
  sky: s.amountSky,
  violet: s.amountViolet,
  "muted-struck": s.amountMuted,
};

/** The lead line with the subject's name in bold — the FIRST occurrence only. */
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

/**
 * Copy of `components/notifications/NotificationRow.tsx`. The words, the
 * hrefs and the treatment come from the same pure modules the Pages row reads
 * (`notificationCopy`, `notificationTreatments`). The row's link goes through
 * `SiteLink`, so a target with an App Router page is a soft navigation to it
 * and anything else a plain link to the Pages URL. Its time is relative to `now`, the instant the inbox was read
 * (the buckets' too), drawn in the row's first render: the inbox is rendered only in the browser, so no
 * hydration to wait for, and the rail never widens after the row paints (it moved the rows below it).
 */
export function NotificationRow({
  notification,
  now,
  onClick,
}: {
  notification: NotificationRowType;
  now: number;
  onClick: (n: NotificationRowType) => void;
}) {
  const copy = renderCopy(notification, notification.assets);
  const treatment = treatmentFor(notification.type);
  const names = subjectNames(notification);

  const rowClass = [s.row, notification.read ? "" : s.unread, treatment.dim ? s.dim : ""].filter(Boolean).join(" ");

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
            {/* A span, not a second link: the action goes where the row goes. */}
            <span className={s.actionBtn}>{copy.action.label}</span>
          </div>
        )}
      </div>

      <div className={s.rail}>
        {copy.amount && (
          <span className={`${s.amount} ${AMOUNT_CLASS[copy.amount.tone]}`}>{amountText(copy.amount)}</span>
        )}
        <span className={s.time}>{formatRelativeTime(notification.created_at, now)}</span>
        {notification.read ? (
          <span className={s.dotSpacer} aria-hidden />
        ) : (
          <span className={s.dot} aria-label="unread" />
        )}
      </div>
    </div>
  );

  const handleClick = () => onClick(notification);

  return copy.href ? (
    <SiteLink href={copy.href} onClick={handleClick} className={s.rowLink} aria-label={copy.title}>
      {inner}
    </SiteLink>
  ) : (
    <button type="button" onClick={handleClick} className={s.rowLink} aria-label={copy.title}>
      {inner}
    </button>
  );
}
