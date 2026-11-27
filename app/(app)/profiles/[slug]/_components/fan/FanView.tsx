import { Suspense } from "react";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { Globe, LogOut, Settings, Share } from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "../fanProfile.module.css";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { extractNameFromXHandle, formatCompactNumber, getInitials } from "@/utils/utils";
import type { FavoriteEpisodeRow } from "@/utils/favoriteItems";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SignOutButton } from "@/app/(app)/_components/shell/islands/ChromeControls";
import { AdminHub } from "@/app/_shared/islands/AdminHub";
import { profileHubEntity } from "../../_lib/hubEntity";
import { liveData } from "../../_lib/liveModel";
import { VIEWER_GATED } from "../../_lib/skeletonFit";
import type { SectionProps } from "../../_lib/sectionTypes";
import type { ProfilePageModel } from "../../_lib/pageModel";
import { dialog } from "../primitives/delegated";
import { BackButton } from "../islands/BackButton";
import { OwnerPledges } from "../islands/OwnerPledges";
import { FavoritesPromptShown } from "@/app/_shared/onboarding/FavoritesPromptBand";
import { shouldShowFavoritesPrompt } from "@/app/_shared/onboarding/promptRules";
import { EpisodeActivity } from "./EpisodeActivity";
import { FanActivitySection } from "./FanActivity";
import { FanFavorites } from "./FanFavorites";

/**
 * THE FAN VIEW — the server copy of `FanProfileView`: the site design system (`/explore`'s
 * stylesheet, as the original imports it), the hero with its stat rail, then the fixed sections
 * (no `page_config`): the owner's pledges, the favourites, activity / comments, episode activity,
 * the owner's sign-out. Three parts, one per page region (`_components/regions.tsx`), each in its
 * own `e.root` (the stylesheet's tokens and type):
 *
 * - `FanNav`: Back and, for an admin, the Admin Hub (static once the view is known).
 * - `FanHero`: entity tier (avatar, name, bio, socials); the buttons are a viewer hole (the
 *   owner's), the stat rail a live hole (the vote totals).
 * - `FanBody`: content tier, the visitor's version in the saved page. The owner's version (the
 *   favorites prompt, their pledges, Add and remove controls, the watchlist, their copy, sign-out)
 *   is rendered by the owner hole, which hides this one. The page's viewer fit (`fit`) sizes the
 *   owner's parts in the skeletons and holds their buttons' box.
 *
 * Not ported: "Replace photo" (the pencil's tool; finalization F3).
 */

/** `e.root` sets a viewport-tall minimum for the whole view; each part sizes to its content. */
const PART = { minHeight: "auto" } as const;

export function FanNav({ model }: SectionProps) {
  return (
    <div className={e.root} style={PART} data-profile-view="fan">
      <div className={`${e.container} ${s.backRow}`} {...skeletonTarget("fan-nav")}>
        <BackButton />
        <AdminHub entity={profileHubEntity(model)} />
      </div>
    </div>
  );
}

/** The browse hero, same anatomy as /explore: ArcPattern, a display-ramp title, then the stat
 *  rail. The name is the page's <h1>. */
export function FanHero({ model }: SectionProps) {
  const { profile } = model;
  const name = model.displayName;

  return (
    <div className={e.root} style={PART} data-profile-view="fan">
      <section className={`${e.hero} ${s.hero}`} id="hero" data-section-ref-key="hero" {...skeletonTarget("hero")}>
        <ArcPattern className={e.heroArcs} size={430} />
        <div className={`${e.container} ${e.heroInner}`}>
          <div className={s.identity}>
            <HexagonVoterAvatar src={profile.image_url} initials={getInitials(name)} size="xl" className={s.avatar} />
            <h1 className={e.heroTitle}>{name}</h1>
            {profile.bio && <p className={s.bio}>{profile.bio}</p>}

            {(profile.x_handle || profile.website) && (
              <div className={s.socials}>
                {profile.x_handle && (
                  <a
                    href={`https://twitter.com/${extractNameFromXHandle(profile.x_handle)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={s.social}
                    aria-label={`${name} on X`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </a>
                )}
                {profile.website && (
                  <a href={profile.website} target="_blank" rel="noopener noreferrer" className={s.social} aria-label={`${name}'s website`}>
                    <Globe className="w-[18px] h-[18px]" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            <ViewerSlot id="fan-actions">
              <FanActions model={model} isOwner={false} />
            </ViewerSlot>
          </div>

          {/* Below the buttons, which grow on the owner's own page: invisible while the hint says
              signed in until the page's viewer fit has reserved their box. */}
          <div className={`contents ${VIEWER_GATED}`}>
            <Suspense fallback={<FanStats />}>
              <LiveFanStats model={model} />
            </Suspense>
          </div>
        </div>
      </section>
    </div>
  );
}

/** The hero's buttons: the owner gets their pledges door (with the pledging UI) and Settings. */
function FanActions({ model, isOwner }: { model: ProfilePageModel; isOwner: boolean }) {
  return (
    <div className={s.actions}>
      {/* The owner's door to /pledges follows the pledging UI gate; with it
          off the owner gets the visitor's Vote now, with this profile picked. */}
      {isOwner && model.pledgingUi ? (
        <SiteLink href="/pledges" className={`${e.btn} ${e.btnPrimary}`}>
          View my pledges
        </SiteLink>
      ) : (
        <SiteLink href={model.voteHref} className={`${e.btn} ${e.btnPrimary}`}>
          Vote now
        </SiteLink>
      )}
      <button type="button" className={`${e.btn} ${e.btnSecondary}`} {...dialog("share", { kind: "fan" })}>
        <Share className="w-4 h-4" aria-hidden="true" />
        Share
      </button>
      {isOwner && (
        <SiteLink href={`/profiles/${model.identifier}/edit`} className={`${e.btn} ${e.btnSecondary}`}>
          <Settings className="w-4 h-4" aria-hidden="true" />
          Settings
        </SiteLink>
      )}
    </div>
  );
}

/** The owner's hero buttons (a viewer hole); null keeps the visitor's. */
export async function ViewerFanActions({ model }: SectionProps) {
  return (await liveData(model).isOwner()) ? <FanActions model={model} isOwner /> : null;
}

/**
 * The owner gets the favorites prompt at the top of their body, from its hole and in its place in
 * the HTML: they follow nothing (their lists are the page's) and have not said "Not now" (the
 * session's cookie). The page's viewer fit reserves it (`_components/regions.tsx` `ViewerFit`).
 */
export async function ownerSeesPrompt(model: ProfilePageModel): Promise<boolean> {
  const viewer = model.viewer;
  if (!viewer) return false;
  const [podcasts, speakers] = await Promise.all([model.data.podcastFavorites(), model.data.speakerFavorites()]);
  return shouldShowFavoritesPrompt({
    profileId: viewer.profileId,
    follows: podcasts.length + speakers.length > 0,
    dismissed: !!viewer.favoritesPromptDismissed,
  });
}

/**
 * The fan view below the hero. `owner` renders the owner's version (`watchlist` is theirs);
 * every list comes from the cached reads, so the visitor's version is in the saved page.
 */
export async function FanBody({ model, owner, watchlist }: SectionProps & { owner: boolean; watchlist?: FavoriteEpisodeRow[] }) {
  // The favourites and the activity tab draw these; the episode activity renders nothing for
  // almost every fan, so it is decided here rather than given a boundary of its own.
  const [prompt] = await Promise.all([
    owner ? ownerSeesPrompt(model) : false,
    model.data.podcastFavorites(),
    model.data.fanActivity(1),
    model.data.episodeActivity(),
  ]);
  return (
    <div className={`${e.root} grow`} style={PART} data-profile-view="fan" {...skeletonTarget("fan-body")}>
      {prompt && model.viewer && <FavoritesPromptShown surface="profile" profileId={model.viewer.profileId} />}
      <div className={e.container}>
        {owner && model.pledgingUi && <OwnerPledges />}
        <FanFavorites model={model} owner={owner} watchlist={watchlist} />
        <FanActivitySection model={model} owner={owner} />
        <EpisodeActivity model={model} />

        {/* Own-profile sign out: mobile's avatar goes straight to the profile (no
            dropdown), so this is the mobile sign-out path. QA-14 / Relay #469. */}
        {owner && (
          <section className={e.section}>
            <div className={s.signOutRow}>
              <SignOutButton className={buttonVariants({ variant: "ghost", size: "sm" })}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </SignOutButton>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

const STAT_HINTS = {
  votes: "Votes this fan has cast on guest nominations",
  nominees: "Guests this fan has voted for",
  podcasts: "Shows this fan follows",
  speakers: "Speakers this fan follows",
};

/**
 * The hero rail. Votes and nominees are real totals; the two favourite counts
 * are the length of the page the favourites read fetched (24), as in the
 * original (docs/tech-debt.md).
 */
export function FanStats({ counts }: { counts?: { votes: number; nominees: number; podcasts: number; speakers: number } }) {
  const cells = [
    { label: "Votes cast", n: counts?.votes, hint: STAT_HINTS.votes },
    { label: "Nominees", n: counts?.nominees, hint: STAT_HINTS.nominees },
    { label: "Podcasts", n: counts?.podcasts, hint: STAT_HINTS.podcasts },
    { label: "Speakers", n: counts?.speakers, hint: STAT_HINTS.speakers },
  ];
  return (
    <div className={e.heroStats}>
      {cells.map((stat) => (
        <HoverTip key={stat.label} label={stat.hint} className="block">
          <div className={s.stat} data-fan-stat={stat.label}>
            <div className={e.statN}>{stat.n === undefined ? "–" : formatCompactNumber(stat.n)}</div>
            <div className={e.statL}>{stat.label}</div>
          </div>
        </HoverTip>
      ))}
    </div>
  );
}

async function LiveFanStats({ model }: SectionProps) {
  const [counts, podcasts, speakers] = await Promise.all([
    liveData(model).voteCounts(),
    model.data.podcastFavorites(),
    model.data.speakerFavorites(),
  ]);
  return <FanStats counts={{ votes: counts.votes, nominees: counts.nominees, podcasts: podcasts.length, speakers: speakers.length }} />;
}
