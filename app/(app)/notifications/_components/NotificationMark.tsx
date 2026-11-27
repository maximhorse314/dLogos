import { PersonMark, ShowMark } from "@/app/_shared/sections/nominationCard/Marks";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { initialsOf } from "@/app/_shared/lib/browseLogic";
import type { NotificationAssets } from "@/interfaces/notification";
import type { NotificationTreatment } from "@/lib/notifications/notificationTreatments";
import s from "./notifications.module.css";

const TONE_CLASS: Record<NotificationTreatment["tone"], string> = {
  gold: s.toneGold,
  sky: s.toneSky,
  violet: s.toneViolet,
  teal: s.toneTeal,
  warn: s.toneWarn,
  mute: s.toneMute,
};

/**
 * Copy of `components/notifications/NotificationMark.tsx`: the nomination
 * card's person → arrow → show lockup with the type's badge on the corner.
 *
 * The marks are the App Router copies (`sections/nominationCard/Marks`, the
 * server `BlinkerArrow`, the shared hexagon), which draw their images through
 * `next/image` with initials underneath; a broken image falls back to the
 * initials through the site's one fallback path (`ImageFallbacks`) instead of
 * a per-mark `onError`. Images arrive render-ready from the route's
 * enrichment (`services/notifications/enrich.ts`).
 */
export function NotificationMark({
  treatment,
  nomineeName,
  podcastName,
  assets,
}: {
  treatment: NotificationTreatment;
  nomineeName: string | null;
  podcastName: string | null;
  assets?: NotificationAssets | null;
}) {
  const Icon = treatment.icon;
  const badgeTone = TONE_CLASS[treatment.tone];

  if (treatment.subject === "none") {
    return (
      <span className={s.lockup}>
        <span className={`${s.badge} ${s.badgeSolo} ${badgeTone}`}>
          <Icon size={17} aria-hidden="true" />
        </span>
      </span>
    );
  }

  if (treatment.subject === "actor") {
    return (
      <span className={s.lockup}>
        <HexagonVoterAvatar
          src={assets?.nominee_image ?? null}
          initials={initialsOf(nomineeName ?? "")}
          size="md"
          variant="teal"
        />
        <span className={`${s.badge} ${badgeTone}`}>
          <Icon size={13} aria-hidden="true" />
        </span>
      </span>
    );
  }

  return (
    <span className={s.lockup}>
      <span className={s.mark}>
        <PersonMark name={nomineeName ?? ""} image={assets?.nominee_image ?? null} />
      </span>
      <span className={s.arrow}>
        <BlinkerArrow size="sm" />
      </span>
      <span className={s.mark}>
        <ShowMark name={podcastName ?? ""} image={assets?.podcast_image ?? null} />
      </span>
      <span className={`${s.badge} ${badgeTone}`}>
        <Icon size={13} aria-hidden="true" />
      </span>
    </span>
  );
}
