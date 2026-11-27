"use client";

import { ArrowUpRight } from "lucide-react";
import { getHighResTwitterAvatar } from "@/utils/utils";
import s from "../nominate.module.css";
import { img } from "@/lib/landing/imageUrls";
import { useScramble } from "../hooks/motion";
import type { Fan, Payoff } from "@/lib/nominate/logic";
import { Art } from "../Art";

/**
 * `prototypes/nominate/components/PayoffCard.tsx`: the finished pairing's one
 * fact, which vote this fan would cast, as a single line of text (no pill since
 * 2026-09-29). Client for the voter-number scramble on arrival.
 *
 * For a nomination that already exists the line leads with the faces of the
 * people behind the count (live public signatures, never invented) and links to
 * the live page. While the pair is still being checked the line holds its box,
 * hidden, so its landing never moves anything, and it never shows "#0".
 * Vote now is not here: it sits under this line (`PickerStage`'s pair actions).
 */

/** A supporter's photo: already absolute (`services/nominationSupporters`), only proxied here. */
function fanPhoto(raw: string): string {
  if (!/^https?:\/\//i.test(raw)) return "";
  return img(getHighResTwitterAvatar(raw) || raw);
}

export function PayoffCard({ payoff, fans }: { payoff: Payoff; fans: Fan[] }) {
  const known = payoff.kind !== "unknown";
  const yourVote = useScramble(payoff.yourVote ?? 0, known);
  const faces = payoff.kind === "join" ? fans.slice(0, 5) : [];
  const classes = [s.voterBadge];
  if (!known) classes.push(s.voterBadgeHidden);

  const body = (
    <>
      {faces.length > 0 ? (
        <span className={s.voterFaces} aria-hidden="true">
          {faces.map((fan, i) => (
            // Strings only: a raw number here is dropped on the client and bails hydration.
            <span key={fan.id} className={s.voterFace} style={{ "--fan-i": String(i) } as React.CSSProperties}>
              <Art src={fanPhoto(fan.imageUrl)} name={fan.initials} size={32} />
            </span>
          ))}
        </span>
      ) : null}
      <span>
        You&apos;d be voter <span className={s.voterNum}>#{yourVote}</span>
      </span>
      {payoff.href ? <ArrowUpRight size={15} strokeWidth={2.2} className={s.voterArrow} aria-hidden="true" /> : null}
    </>
  );

  return (
    <div className={s.payoff}>
      {payoff.href ? (
        <a
          className={classes.join(" ")}
          href={payoff.href}
          target="_blank"
          rel="noreferrer"
          aria-label={`You'd be voter #${(payoff.yourVote ?? 0).toLocaleString("en-US")}. See the live nomination.`}
        >
          {body}
        </a>
      ) : (
        <span className={classes.join(" ")} aria-hidden={known ? undefined : true}>
          {body}
        </span>
      )}
    </div>
  );
}
