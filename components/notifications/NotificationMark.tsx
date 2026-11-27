import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { initialsOf } from "@/components/explore-delphi/exploreLogic";
import type { NotificationAssets } from "@/interfaces/notification";
import type { NotificationTreatment } from "./notificationTreatments";
import s from "@/app/(app)/notifications/_components/notifications.module.css";

const TONE_CLASS: Record<NotificationTreatment["tone"], string> = {
  gold: s.toneGold,
  sky: s.toneSky,
  violet: s.toneViolet,
  teal: s.toneTeal,
  warn: s.toneWarn,
  mute: s.toneMute,
};

interface Props {
  treatment: NotificationTreatment;
  /** Snapshot names from `metadata`. A picture may be missing; the name is not. */
  nomineeName: string | null;
  podcastName: string | null;
  assets?: NotificationAssets | null;
}

/**
 * WHAT REPLACES THE BELL.
 *
 * Every row used to wear the same 48px gradient square with one Radix bell in
 * it, for all ten types. The subject was in the sentence and nowhere else, so a
 * page of notifications was a page of grey squares.
 *
 * The lockup is the nomination card's own pair — gold-ring person, blinking gold
 * arrow, violet-plate show — one step below its rail size (38px against 46px),
 * with the type's badge on the corner. That is deliberate reuse rather than a
 * lookalike: the marks are `components/explore-delphi/Marks`, so a notification
 * about a nomination is drawn by the same code that draws the nomination.
 *
 * IMAGES ARE RENDER-READY WHEN THEY ARRIVE. `PersonMark` and `ShowMark` resolve
 * NOTHING — they put whatever `src` they are given into an `<img>` — so the g66
 * chain runs server-side in `services/notifications/enrich.ts` and this
 * component only decides what to draw. Getting that backwards is what puts
 * podcast placeholder art on a human face. `Marks`'s own `Face` carries the
 * pre-hydration broken-image guard (g95), which is the other reason to use it
 * rather than an `<img>` written here.
 *
 * A MISSING PICTURE IS A NORMAL ROW. Initials, from the snapshot name, never a
 * broken glyph and never a stock graphic. A missing NAME too: the mark still
 * draws, with the "?" `initialsOf` returns, because the badge and the sentence
 * carry the meaning either way.
 */
export function NotificationMark({ treatment, nomineeName, podcastName, assets }: Props) {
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
        {/*
         * The fan hexagon, and the ONE mark in this file that resolves its own
         * image — it always has. The reply metadata identifies the replier by
         * display name only, so `src` is null today and the initials are the
         * whole mark; the prop is passed anyway so the day the comments route
         * writes an avatar, this renders it with no change here.
         */}
        <HexagonVoterAvatar
          src={assets?.nominee_image ?? null}
          alt=""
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

export default NotificationMark;
