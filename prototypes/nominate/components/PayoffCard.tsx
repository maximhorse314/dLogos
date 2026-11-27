import { ArrowUpRight } from "lucide-react";
import { getHighResTwitterAvatar } from "@/utils/utils";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Art } from "./Art";
import { img, useScramble } from "./hooks";
import type { Fan, Payoff } from "./logic";

/**
 * A supporter's photo.
 *
 * The bare-filename resolution deliberately does NOT happen here. These rows
 * come from PROD and profiles.image_url is very often a bare filename
 * ("robkingston_916927466702217216_CrG9cZ1R.jpg" is a real value on this
 * nomination), but the app's getAvatarImageUrl resolves one against whatever
 * Supabase project the CURRENT environment points at, which locally is
 * staging. Every photo then 404s and the row silently degrades to initials.
 * The proxy route resolves them against prod's bucket instead, so what
 * arrives here is always absolute and only needs the image proxy (g19/g66).
 */
function fanPhoto(raw: string): string {
  if (!/^https?:\/\//i.test(raw)) return "";
  return img(getHighResTwitterAvatar(raw) || raw);
}

interface PayoffCardProps {
  payoff: Payoff;
  /** The people who already asked. Empty for a pairing nobody has asked for. */
  fans: Fan[];
}

/**
 * The finished pairing's one fact: which vote this fan would cast.
 *
 * A single line of text (no pill since 2026-09-29), because everything else
 * the card used to say was already on screen: the pair's names sit under the
 * marks, and "N fans have already asked" restated the number. For a
 * nomination that already exists the line leads with the faces of the people
 * behind the count (live signatures, never invented) and links to the live
 * page. A pairing nobody has asked for yet just reads "You'd be voter #1".
 *
 * While the pair is still being checked the line holds its box, hidden
 * (visibility, not display), so it landing never moves anything, and it
 * never shows "#0": zero is the one number this card must not invent.
 */
export function PayoffCard({ payoff, fans }: PayoffCardProps) {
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
            <span
              key={fan.id}
              className={s.voterFace}
              // Strings only: a raw number here is dropped on the client and
              // bails hydration (g82).
              style={{ "--fan-i": String(i) } as React.CSSProperties}
            >
              <Art src={fanPhoto(fan.imageUrl)} alt="" name={fan.initials} />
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
