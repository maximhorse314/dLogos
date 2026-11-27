import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ChevronUp } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import type { Triad } from "../_lib/derive";
import { formatDate, formatInt, formatUsdCompact, plural } from "../_lib/format";
import type { PageModel } from "../_lib/model";
import { Orbit } from "./Orbit";
import { PrototypeMark } from "./PrototypeMark";
import { SharePreview } from "./SharePreview";
import { ShareButton } from "./islands/ShareButton";
import s from "./endgame.module.css";

/** "2 of 3 causes" while a cause has no campaign yet, as its panel in the Causes section says. */
function causesFunded({ count, funded }: Triad["causes"]): string {
  const causes = plural(count, "cause", "causes");
  return funded === count ? causes : `${formatInt(funded)} of ${causes}`;
}

/**
 * The hero (spec §3): the gold-ring portrait in its orbit, who they are, and the at-a-glance
 * figures (what they have said, where fans want them, what they back, who leads their fans), each
 * a jump to its section. It renders from the dossier at once; nothing here waits on a section.
 */
export function Hero({ model }: { model: PageModel }) {
  const { identity, appearances } = model.research;
  const { triad } = model;
  return (
    <section id="overview" className={s.hero} aria-labelledby="speaker-name">
      <div className={s.heroGrid} aria-hidden />
      <div className={s.heroLight} aria-hidden />
      <PrototypeMark />
      <div className={s.container}>
        <Orbit name={identity.name} portraitUrl={identity.portraitUrl} shows={appearances.map((a) => a.show)} />
        <div className={s.identity}>
          <ul className={s.domains} aria-label="Domains">
            {identity.domains.map((domain) => (
              <li key={domain} className={s.domain}>
                {domain}
              </li>
            ))}
          </ul>
          <h1 id="speaker-name" className={s.name}>
            {identity.name}
          </h1>
          <p className={s.role}>{identity.role}</p>
        </div>
        <nav className={s.triad} aria-label="At a glance">
          <a href="#conversations" className={s.triadItem}>
            <span className={s.triadLabel}>Conversations</span>
            <span className={s.triadValue}>
              {triad.conversations.count}
              <span className={s.triadUnit}>appearances</span>
            </span>
            <span className={s.triadCaption}>
              Latest: {triad.conversations.latestShow}, {formatDate(triad.conversations.latestDate)}
            </span>
          </a>
          <a href="#requested" className={s.triadItem}>
            <span className={s.triadLabel}>Requested</span>
            <span className={s.triadValue}>
              {formatInt(triad.requested.votes)}
              <span className={s.triadUnit}>votes</span>
            </span>
            <span className={s.triadCaption}>
              On {triad.requested.shows} shows. Most wanted on {triad.requested.topShow}.
            </span>
          </a>
          <a href="#causes" className={s.triadItem}>
            <span className={s.triadLabel}>Causes</span>
            <span className={s.triadValue}>
              {formatUsdCompact(triad.causes.raisedUsd)}
              <span className={s.triadUnit}>raised</span>
            </span>
            <span className={s.triadCaption}>
              For {causesFunded(triad.causes)}, through {plural(triad.causes.campaigns, "dLogos campaign", "dLogos campaigns")}.
            </span>
          </a>
          <a href="#fans" className={s.triadItem}>
            <span className={s.triadLabel}>Top fans</span>
            <span className={s.triadValue}>
              {formatInt(triad.fans.count)}
              <span className={s.triadUnit}>fans</span>
            </span>
            <span className={cn(s.triadCaption, s.triadFans)}>
              <span className={s.triadHexes} aria-hidden>
                {triad.fans.top.map((fan) => (
                  <HexagonVoterAvatar key={fan.id} initials={twoInitials(fan.name)} size="xs" />
                ))}
              </span>
              <span>
                Led by {triad.fans.leader.name}, who brought {formatInt(triad.fans.leader.recruited)} voters.
              </span>
            </span>
          </a>
        </nav>
        <div className={s.ctaRow}>
          <SiteLink href={model.voteHref} className={cn(buttonVariants({ variant: "primary", size: "lg" }), s.cta)}>
            <ChevronUp className="h-4 w-4" aria-hidden />
            Vote for {identity.firstName}
          </SiteLink>
          <ShareButton
            className={s.cta}
            spec={{
              url: model.shareUrl,
              text: `${identity.name} on dLogos: the conversations, the causes, and where fans want ${identity.firstName} next.`,
              title: identity.name,
              target: { kind: "profile", profileType: "speaker", profileSlug: identity.dlogosSlug.prod, xHandle: identity.xHandle ?? undefined },
              surface: "speaker_endgame_prototype",
            }}
            preview={<SharePreview name={identity.name} role={identity.role} portraitUrl={identity.portraitUrl} />}
            previewTitle={identity.name}
            previewDescription={identity.role}
          />
        </div>
      </div>
    </section>
  );
}
