import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import type { OwnSignature } from "@/services/votes";
import s from "./nominate.module.css";

/*
 * SHAPE'S COPY THAT NAMES DATA (docs/routes/nominate.md, "Card steps: a static frame"): the
 * title on `/comment` (its variant comes from the entry) and the line under it on both routes.
 * Each is a hole in Shape's frame (`frames/ShapeFrame.tsx`) with its pulse here; the line's
 * signed-in version is the comment viewer part's (`loadNominateViewerPart`). Hook-free.
 */

export type ShapeVariant = "vote" | "voice" | "pledge" | "boost";

export function ShapeTitle({ variant }: { variant: ShapeVariant }) {
  return <h2 className={s.stepTitle}>{variant === "vote" ? "Tell us why you are voting!" : "Add your voice."}</h2>;
}

export function ShapeTitlePulse() {
  return (
    <h2 className={s.stepTitle}>
      <TextBone text="Tell us why you are voting!" />
    </h2>
  );
}

/**
 * `moneyRecorded`: `?pl=` / `?bo=` is the signed-in fan's own confirmed pledge / paid boost on the
 * pair (the viewer part's read); the "recorded" copy needs it, never the entry alone. `own` is the
 * vote the words attach to (`?sig=`'s, or the viewer's).
 */
export function shapeSubCopy({
  variant,
  speaker,
  show,
  own,
  moneyRecorded = false,
}: {
  variant: ShapeVariant;
  speaker: Pick<LiveSpeaker, "shortName">;
  show: Pick<LiveShow, "name">;
  own: OwnSignature | null;
  moneyRecorded?: boolean;
}): string {
  if ((variant === "pledge" || variant === "boost") && moneyRecorded) {
    return `Your ${variant} is recorded. Say why ${speaker.shortName} on ${show.name} matters, and your words travel with it.`;
  }
  if (variant === "voice" || (variant !== "vote" && own)) {
    return `You already voted for this one. Say why ${speaker.shortName} on ${show.name} matters, and your words travel with your vote.`;
  }
  return `Your comment adds depth and signals why this guest appearing on ${show.name} would be valuable.`;
}

export function ShapeSub(props: Parameters<typeof shapeSubCopy>[0]) {
  return <p className={`${s.stepSub} ${s.stepSubLead}`}>{shapeSubCopy(props)}</p>;
}

/** The line's pulse, as long as its usual copy on the route (the journey's vote; a recorded pledge). */
export function ShapeSubPulse({ backing }: { backing: boolean }) {
  return (
    <p className={`${s.stepSub} ${s.stepSubLead}`}>
      <TextBone
        text={
          backing
            ? "Your pledge is recorded. Say why Demis on Lex Fridman Podcast matters, and your words travel with it."
            : "Your comment adds depth and signals why this guest appearing on Lex Fridman Podcast would be valuable."
        }
      />
    </p>
  );
}
