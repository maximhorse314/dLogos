import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ArrowUpRight } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { fundingForCause, type CauseFunding } from "../../_lib/derive";
import { formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Campaign, Cause, RequestedShow } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import s from "../endgame.module.css";

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

/** A share of a goal as a CSS width; at least a sliver, so a small sum still shows. */
function percent(raised: number, goal: number): string {
  if (goal <= 0) return "0%";
  return `${Math.max(2, Math.min(100, Math.round((raised / goal) * 100)))}%`;
}

/** Gold on a hairline track with quarter ticks (spec §4: the Causes instrument). */
function Meter({ raised, goal, small = false }: { raised: number; goal: number; small?: boolean }) {
  return (
    <div
      className={cn(s.meter, small && s.meterSmall)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={raised}
      aria-valuetext={`${formatUsd(raised)} of ${formatUsd(goal)}`}
    >
      <span className={s.meterFill} style={{ width: percent(raised, goal) }} />
    </div>
  );
}

function CampaignRow({ campaign, show, first }: { campaign: Campaign; show: RequestedShow | undefined; first: string }) {
  return (
    <li className={s.campaignRow}>
      {show ? <ShowPlate show={show.show} sizes="32px" className={s.campaignPlate} /> : null}
      <div className={s.campaignBody}>
        <p className={s.campaignName}>
          {first} on {show ? show.show.name : "a show"}
        </p>
        <Meter raised={campaign.pledgedUsd} goal={campaign.goalUsd} small />
        <p className={s.meta}>
          {formatUsd(campaign.pledgedUsd)} of {formatUsd(campaign.goalUsd)} · {plural(campaign.backers, "backer", "backers")}
        </p>
      </div>
    </li>
  );
}

function CausePanel({
  cause,
  funding,
  shows,
  first,
  voteHref,
}: {
  cause: Cause;
  funding: CauseFunding;
  shows: Map<string, RequestedShow>;
  first: string;
  voteHref: string;
}) {
  const logo = resolveAvatarSrc(cause.org.logoUrl);
  return (
    <article className={s.cause} aria-labelledby={`cause-${cause.id}`}>
      {/* A beneficiary wears the green ring (the house mark from pledging: people gold, shows violet, fans teal). */}
      <div className={s.causeLogo}>
        <span className={s.causeLogoSpacer}>
          <span className={s.causeLogoArt}>
            <span aria-hidden>{twoInitials(cause.org.name)}</span>
            {logo ? <AvatarPhoto src={logo} alt="" fill sizes="92px" className={s.causeLogoImg} /> : null}
          </span>
        </span>
      </div>
      <h3 id={`cause-${cause.id}`} className={s.causeName}>
        {cause.name}
      </h3>
      <a className={s.causeOrg} href={cause.org.url} {...EXTERNAL}>
        {cause.org.name} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </a>

      <div className={s.causeBlock}>
        <p className={s.causeLabel}>Why it matters to {first}</p>
        {cause.why.quote ? <blockquote className={s.causeQuote}>{cause.why.quote}</blockquote> : null}
        <p className={s.causeWhy}>{cause.why.context}</p>
        <p className={s.source}>
          Source:{" "}
          <a href={cause.why.source.url} {...EXTERNAL}>
            {cause.why.source.publisher}
          </a>
        </p>
      </div>

      <div className={s.causeBlock}>
        <p className={s.causeLabel}>On the public record</p>
        <ul className={s.giving}>
          {cause.giving.map((g) => (
            <li key={`${g.label}-${g.source.url}`} className={s.givingRow}>
              {g.amountUsd ? <span className={s.givingAmount}>{formatUsd(g.amountUsd)}</span> : null}
              <span className={s.givingLabel}>
                {g.label}
                {g.year ? ` (${g.year})` : ""}
              </span>
              <span className={s.source}>
                <a href={g.source.url} {...EXTERNAL}>
                  {g.source.publisher}
                </a>
              </span>
            </li>
          ))}
        </ul>
        {cause.initiatives.length > 0 ? (
          <ul className={s.initiatives} aria-label="Named initiatives">
            {cause.initiatives.map((name) => (
              <li key={name} className={s.initiative}>
                {name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className={cn(s.causeBlock, s.causeDlogos)}>
        <p className={s.causeLabel}>On dLogos</p>
        {funding.campaigns.length > 0 ? (
          <>
            <p className={s.causeRaised}>
              <span className={s.causeRaisedValue}>{formatUsd(funding.raisedUsd)}</span> raised of {formatUsd(funding.goalUsd)}
            </p>
            <Meter raised={funding.raisedUsd} goal={funding.goalUsd} />
            <p className={s.meta}>
              {plural(funding.backers, "backer", "backers")} across {plural(funding.campaigns.length, "campaign", "campaigns")}
            </p>
            <ul className={s.campaigns}>
              {funding.campaigns.map((c) => (
                <CampaignRow key={c.id} campaign={c} show={shows.get(c.showId)} first={first} />
              ))}
            </ul>
          </>
        ) : (
          <p className={s.note}>
            No dLogos campaign funds this cause yet. The first one starts with a nomination.{" "}
            <SiteLink href={voteHref} className={s.inlineLink}>
              Nominate {first}
            </SiteLink>
          </p>
        )}
      </div>
    </article>
  );
}

/** Causes (spec §3): arch-topped windows, each the real record and the mock dLogos campaigns funding it now. */
export async function CausesBody({ model }: { model: PageModel }) {
  const { causes, campaigns, shows } = await loadSection(model, "causes");
  const byId = new Map(shows.map((show) => [show.id, show]));
  const first = model.research.identity.firstName;
  return (
    <div className={cn(s.causes, s.reveal)} data-section-body>
      {causes.map((cause, i) => (
        <CausePanel
          key={cause.id}
          cause={cause}
          funding={fundingForCause(campaigns, i)}
          shows={byId}
          first={first}
          voteHref={model.voteHref}
        />
      ))}
    </div>
  );
}

/** The streaming fallback: three empty windows. */
export function CausesSkeleton() {
  return (
    <div className={s.causes} aria-busy="true" aria-label="Loading the causes">
      {[0, 1, 2].map((i) => (
        <div key={i} className={cn(s.cause, s.causeBones)}>
          <Bone className={s.boneLogo} />
          <Bone className={s.boneLineM} />
          <div className={s.boneStack}>
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineM} />
          </div>
          <Bone className={s.boneMeter} />
        </div>
      ))}
    </div>
  );
}
