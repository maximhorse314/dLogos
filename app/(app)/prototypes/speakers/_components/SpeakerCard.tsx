import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { LinkPendingReporter } from "@/app/_shared/primitives/linkPending";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { deriveTriad } from "../_lib/derive";
import { formatInt, formatUsdCompact, plural } from "../_lib/format";
import type { SpeakerEntry } from "../_lib/registry";
import type { SpeakerKey } from "../_lib/schema";
import s from "./endgame.module.css";

/** One speaker on the index: the gold-ring portrait, who they are, and the triad in one line. */
export function SpeakerCard({ speakerKey, entry }: { speakerKey: SpeakerKey; entry: SpeakerEntry }) {
  const { identity } = entry.research;
  const triad = deriveTriad(entry.research, entry.mock);
  const photo = resolveAvatarSrc(identity.portraitUrl);
  return (
    <li>
      {/* A link may hold block content (its parent li allows flow content), so the name can be a real h2. */}
      <Link href={`/prototypes/speakers/${speakerKey}`} prefetch={false} className={s.speakerCard}>
        <div className={s.cardPortrait}>
          <div className={s.portraitSpacer}>
            <div className={s.portraitPhoto}>
              <span aria-hidden>{twoInitials(identity.name)}</span>
              {photo ? <AvatarPhoto src={photo} alt="" fill sizes="120px" className={s.portraitImg} /> : null}
            </div>
          </div>
        </div>
        <div className={s.cardBody}>
          <p className={s.cardDomains}>{identity.domains.join(" · ")}</p>
          <h2 className={s.cardName}>{identity.name}</h2>
          <p className={s.cardRole}>{identity.role}</p>
          <p className={s.cardTriad}>
            {plural(triad.conversations.count, "conversation", "conversations")} · {formatInt(triad.requested.votes)} votes ·{" "}
            {formatUsdCompact(triad.causes.raisedUsd)} raised
          </p>
          <p className={s.cardGo}>
            Open the page <ArrowRight className="h-4 w-4" aria-hidden />
          </p>
        </div>
        {/* Not a SiteLink: /prototypes/* is not in lib/routes.ts, which would make it a hard link. */}
        <LinkPendingReporter />
      </Link>
    </li>
  );
}
