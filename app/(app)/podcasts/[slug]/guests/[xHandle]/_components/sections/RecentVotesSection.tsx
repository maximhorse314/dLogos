import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { Plus, TrendingUp } from "lucide-react";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import Text from "@/components/ui/atoms/typography/Text";
import {
  generateDisplayName,
  generateGuestPath,
  getAvatarImageUrl,
  getInitials,
} from "@/utils/utils";
import { CarouselDotsStrip, CarouselRoot, CarouselSlide, CarouselTrack } from "./scrollCarousel";
import { wellFormed, ShowArtwork } from "@/app/_shared/primitives/avatars";
import styles from "./RecentVotesSection.module.css";
import { loadRecentVotes } from "../../_lib/gapLoaders";
import { MoreSlides } from "../islands/MoreSlides";
import { loadRecentVotesSlides } from "../../_lib/recentVotesActions";
import { imageUrlOr } from "@/lib/images/renderable";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/** One arrow element for every card: the RSC payload sends it once and refers to it after. */
const ARROW = <BlinkerArrow size="sm" duration={4000} />;

/**
 * "You Might Also Enjoy" body — what `<RecentVotes isHeaderHidden />`
 * (`components/RecentVotes.tsx`) renders; page.tsx draws the divider + h2.
 *
 * Differences forced by server rendering, all invisible:
 * - The card is the link to that nomination (slug-first, so X-less nominees
 *   get a real URL — the original built `/guests/<handle>` and got ""), and
 *   the CTA is the Button's markup on a <span>: interactive content can't
 *   nest in a link.
 * - The recent voter's name is plain text, not a profile link, for the same
 *   reason (a nested <a> is split apart by the HTML parser).
 * - "voted 2 d ago" is computed at render; the original fills it after mount.
 *
 * Paginated: the body renders the first `PAGE` slides and a `MoreSlides` at the
 * end of the track; scrolling towards it fetches the next page
 * (`loadRecentVotesSlides`), so cards the fan never swipes to are never sent.
 * The dots still reflect the full list (the original's 20). The card's
 * repeated utility strings live in `RecentVotesSection.module.css` — short class
 * names — since each one is sent twice (HTML + RSC).
 */
export const RECENT_VOTES_PAGE = 6;
const PAGE = RECENT_VOTES_PAGE;

/** Slides `[offset, offset + PAGE)` (`slides`: those cards), then the loader for the rest (if any) of `total`. */
export function RecentVoteSlides({ slides, offset, total }: { slides: any[]; offset: number; total: number }) {
  const next = offset + PAGE;
  return (
    <>
      {slides.slice(0, PAGE).map((nomination, i) => (
        <CarouselSlide
          key={`${nomination.podcast_id}-${nomination.nominee?.id ?? nomination.x_handle}-${offset + i}`}
          slideClassName={styles.slide}
        >
          <div className={styles.snap}>
            <VoteCard nomination={nomination} />
          </div>
        </CarouselSlide>
      ))}
      {next < total && <MoreSlides action={loadRecentVotesSlides.bind(null, next)} />}
    </>
  );
}

/**
 * Server-rendered and streamed with the page: the carousel's first page (the
 * rest is fetched as the fan swipes towards it — `MoreSlides`).
 */
/** Site-wide (content tier): no params, so it is in the App Shell and every saved page. */
export async function RecentVotesSection() {
  return RecentVotesBody({ recentVotes: await loadRecentVotes() });
}

export function RecentVotesBody({ recentVotes }: { recentVotes: any[] }) {

  if (recentVotes.length === 0) {
    return (
      <div className="w-full">
        <div className="text-center py-8 sm:py-12 px-4 sm:px-8">
          <div className="relative mb-4">
            <div className="w-12 h-12 sm:w-16 sm:h-16 bg-muted rounded-xl flex items-center justify-center mx-auto shadow-lg">
              <TrendingUp className="w-6 h-6 sm:w-8 sm:h-8 text-muted-foreground" />
            </div>
            <div className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 bg-purple-500 rounded-full flex items-center justify-center shadow-lg">
              <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" />
            </div>
          </div>
          <Text variant="h6" className="text-foreground mb-1">
            No votes yet
          </Text>
          <Text variant="bodyS" className="text-muted-foreground max-w-sm sm:max-w-md mx-auto leading-relaxed">
            Be the first to nominate a guest and start shaping conversations.
          </Text>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="relative py-4">
        <CarouselRoot className="w-full">
          <CarouselTrack className="-ml-6">
            <RecentVoteSlides slides={recentVotes.slice(0, PAGE)} offset={0} total={recentVotes.length} />
          </CarouselTrack>
          {recentVotes.length > 1 && (
            <CarouselDotsStrip
              slideCount={recentVotes.length}
              maxDots={6}
              loop
              className="flex justify-center mt-4 sm:mt-6 space-x-1 sm:space-x-2"
              activeClassName="bg-purple-500 scale-125"
              inactiveClassName="bg-gray-300 hover:bg-gray-400 dark:bg-white/30 dark:hover:bg-white/50 w-2 h-2"
            />
          )}
        </CarouselRoot>
      </div>
    </div>
  );
}

/** `ProxiedRoundAvatar`: the fallback always renders, the image covers it and
 *  is hidden if it fails (`AvatarPhoto`, `ImageFallbacks`). */
function RoundAvatar({
  imageUrl,
  sizePx,
  fallback,
  fallbackClassName,
}: {
  imageUrl?: string | null;
  sizePx: number;
  fallback: React.ReactNode;
  /** A module class carrying the fallback's full layout + colors. */
  fallbackClassName: string;
}) {
  const proxied = imageUrl ? imageUrlOr(imageUrl, "") : null;
  return (
    <div className={styles.avatar}>
      <div className={fallbackClassName}>{typeof fallback === "string" ? wellFormed(fallback) : fallback}</div>
      {proxied && (
        <AvatarPhoto src={proxied} alt="" width={sizePx} height={sizePx} loading="lazy" className={styles.avatarImg} />
      )}
    </div>
  );
}

function VoteCard({ nomination }: { nomination: any }) {
  const nomineeName = generateDisplayName(nomination.nominee ?? undefined);
  const podcastSlug = nomination.podcast?.slug ?? "";
  const nominationUrl =
    generateGuestPath(podcastSlug, { slug: nomination.nominee?.slug, x_handle: nomination.x_handle }) ??
    `/podcasts/${podcastSlug}`;
  const firstName = nomination.nominee?.first_name || nomineeName.split(" ")[0];
  const podcastName = nomination.podcast?.name || "Podcast";
  const votesCount: number = nomination.votes_count ?? 0;

  const recentVoter = nomination.votes?.[0]?.voter;
  const recentVoterName = recentVoter ? generateDisplayName(recentVoter) : null;
  const recentVoteAt: string | undefined = nomination.votes?.[0]?.created_at;

  return (
    <SiteLink href={nominationUrl} className={styles.link}>
      <div className={`${styles.card} group`}>
        <div className={styles.body}>
          <div className={styles.pair}>
            <div className={styles.goldRing}>
              <div className={styles.goldInner}>
                <RoundAvatar
                  imageUrl={getAvatarImageUrl(nomination.nominee?.image_url)}
                  sizePx={72}
                  fallback={nomineeName?.split(" ").map((n: string) => n[0]).join("") || "UN"}
                  fallbackClassName={styles.nomineeFallback}
                />
              </div>
            </div>

            {ARROW}

            <div className={styles.podRing}>
              <div className={styles.podInner}>
                <ShowArtwork name={podcastName} src={nomination.podcast?.image_url} alt="" width={68} className="h-full rounded-lg" />
              </div>
            </div>
          </div>

          <h3 className={styles.name}>{nomineeName}</h3>

          <p className={styles.on}>
            on <span className={styles.podName}>{podcastName}</span>
          </p>

          <div className={styles.votes}>
            <span className={styles.count}>{votesCount.toLocaleString()}</span>
            <span className={styles.unit}>{votesCount === 1 ? "vote" : "votes"}</span>
          </div>

          {recentVoterName && recentVoteAt && (
            <div className={styles.voter}>
              <div className={styles.voterAvatar}>
                <RoundAvatar
                  imageUrl={getAvatarImageUrl(recentVoter?.image_url)}
                  sizePx={16}
                  fallback={getInitials(recentVoterName)}
                  fallbackClassName={styles.voterFallback}
                />
              </div>
              <span className={styles.voterText}>
                <span className={styles.voterName}>{recentVoterName}</span>
                {" voted "}
                <span className="flex-shrink-0">{nomination.votes?.[0]?.ago ?? ""}</span>
              </span>
            </div>
          )}

          <span className={`${styles.cta} gradient-btn`}>
            <div className={styles.ctaLabel}>Vote for {firstName}</div>
          </span>
        </div>
      </div>
    </SiteLink>
  );
}
