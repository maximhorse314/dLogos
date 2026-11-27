import {
  Activity,
  ChevronUp,
  DollarSign,
  ExternalLink,
  Headphones,
  Lightbulb,
  MessageCircle,
  PenTool,
  Share2,
  Star,
  Users,
  Wand2,
} from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "../fanProfile.module.css";
import {
  USER_ACTIVITY_TYPE_NOMINATION_SHARE,
  USER_ACTIVITY_TYPE_PETITION_SIGNING,
  USER_ACTIVITY_TYPE_PLEDGE,
  USER_ACTIVITY_TYPE_PODCAST_FAVORITE,
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_REFERRAL,
  USER_ACTIVITY_TYPE_SPEAKER_FAVORITE,
  USER_ACTIVITY_TYPE_TOPIC_COMMENT,
  USER_ACTIVITY_TYPE_TOPIC_CREATION,
  USER_ACTIVITY_TYPE_TOPIC_SHARE,
  USER_ACTIVITY_TYPE_TOPIC_UPVOTE,
} from "@/constants";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { PodcastNominationVoteActivity, UserActivity, UserIdentity } from "@/interfaces/petition";
import { profileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import { generateDisplayName } from "@/utils/utils";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { paramPatch } from "@/app/_shared/lib/urlState";
import { sectionTarget } from "../../_lib/requestModel";
import { lineCount, type FitFont } from "@/app/_shared/lib/textFit";
import { loadFanActivityBody, loadFanActivityPages } from "../../_lib/sectionActions";
import { ACTIVITY_LINK_MAX_PAGE, ACTIVITY_PAGE_SIZE } from "../../_lib/loaders/fan";
import type { FanActivityTab, ProfilePageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { swap, swapCurrent } from "../primitives/delegated";
import { ActivityMore } from "../islands/ActivityMore";
import { PersonMark, ShowArt } from "./marks";

/**
 * The fan view's "Recent activity" / "Comments" panel — the server copy of
 * `FanProfileView`'s tab switch and its two panels. Only the active tab is
 * rendered; the other is a `SwapRegion` swap (`?activity_tab=`). "Show more"
 * appends ONE page under the rows on screen (`ActivityMore` + `FanActivityPages`,
 * `?activity_page=`), so a page is read once, never again on the next click.
 * Comments are the vote comments on the feed's first page, as in the original. The tab switch fires
 * `profile_v1:profile_tab_click` for a signed-in visitor (the original's rule),
 * through the page's click host (`data-capture`, which adds the viewer's side).
 * Content tier: the first state renders from the cached feed (in the saved
 * page); a URL naming another tab or page is applied on hydration. `owner` (a
 * viewer read) only changes the empty-state copy.
 *
 * A person in a row links to their profile ON THE VIEW THE ROW IMPLIES: a
 * favourited speaker opens as a speaker (`?v=speaker`). Every link is by slug.
 */

const TABS: { id: FanActivityTab; label: string }[] = [
  { id: "activity", label: "Activity" },
  { id: "comments", label: "Comments" },
];

const ACTIVITY_URL_STATE = { section: "activity", keys: ["tab"] } as const;

export function FanActivitySection({ model, owner }: SectionProps & { owner: boolean }) {
  return (
    <section className={e.section}>
      <SwapRegion action={loadFanActivityBody.bind(null, sectionTarget(model))} urlState={ACTIVITY_URL_STATE}>
        <FanActivityBody model={model} owner={owner} tab="activity" />
      </SwapRegion>
    </section>
  );
}

/** The panel for one tab, with the feed's first page — first paint and every tab swap. */
export async function FanActivityBody({ model, owner, tab }: { model: ProfilePageModel; owner: boolean; tab: FanActivityTab }) {
  const { rows, total, year } = await model.data.fanActivity(1);
  const comments = voteComments(rows);

  return (
    <div>
      <span hidden {...swapCurrent({ tab })} />
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle} data-fan-panel={tab}>
          {tab === "comments" ? "Comments" : "Recent activity"}
        </h2>
        <div className={e.sortSeg} role="group" aria-label="Profile activity">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              className={tab === t.id ? `${e.sortSegBtn} ${e.sortSegOn}` : e.sortSegBtn}
              data-fan-tab={t.id}
              {...(tab === t.id
                ? {}
                : swap({ tab: t.id }, { href: paramPatch("activity", { tab: t.id === "activity" ? null : t.id, page: null }) }))}
              {...(tab !== t.id
                ? {
                    "data-capture": ANALYTICS_EVENTS.profile.tabClick,
                    "data-capture-signed-in": "",
                    "data-capture-props": JSON.stringify({ profile_id: model.profile.id, tab_id: t.id }),
                  }
                : {})}
            >
              {t.label}
              {t.id === "comments" && comments.length > 0 && ` ${comments.length}`}
            </button>
          ))}
        </div>
      </div>

      <div className="group-data-[loading=replace]/swap:opacity-60 transition-opacity">
        {tab === "comments" ? (
          <CommentsPanel model={model} owner={owner} comments={comments} year={year} />
        ) : (
          <ActivityPanel model={model} owner={owner} rows={rows} total={total} year={year} />
        )}
      </div>
    </div>
  );
}

// ─── Comments ────────────────────────────────────────────────────────────────

function voteComments(rows: UserActivity[]): PodcastNominationVoteActivity[] {
  return (
    rows.filter(
      (a) => a.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE && (a as PodcastNominationVoteActivity).comment,
    ) as PodcastNominationVoteActivity[]
  ).sort((a, b) => new Date(b.activity_timestamp).getTime() - new Date(a.activity_timestamp).getTime());
}

function CommentsPanel({ model, owner, comments, year }: { model: ProfilePageModel; owner: boolean; comments: PodcastNominationVoteActivity[]; year: number }) {
  if (comments.length === 0) {
    return (
      <div className={s.rows}>
        <p className={e.empty}>
          {owner ? "You have not left a comment on a nomination yet." : `${model.displayName} has not left a comment on a nomination yet.`}
        </p>
      </div>
    );
  }
  return (
    <div className={s.rows}>
      {comments.map((vote) => (
        <RowLink key={vote.activity_id} href={activityLink(vote)} className={s.row}>
          <PersonMark name={generateDisplayName(vote.nominee)} imageUrl={vote.nominee?.image_url} size={40} />
          <div className={s.rowBody}>
            <p className={s.rowTitle}>{`Voted for ${generateDisplayName(vote.nominee)} on ${vote.podcast_name}`}</p>
            <p className={s.rowQuote}>&ldquo;{vote.comment}&rdquo;</p>
            <p className={s.rowWhen}>{when(vote.activity_timestamp, year)}</p>
          </div>
          {activityLink(vote) !== "#" && <ExternalLink className={s.rowGo} aria-hidden="true" />}
        </RowLink>
      ))}
    </div>
  );
}

// ─── Activity ────────────────────────────────────────────────────────────────

/** The activity's empty line, the owner's or a visitor's (the skeleton fit counts its lines). */
export function activityEmptyLine(displayName: string, owner: boolean): string {
  return owner ? "Nothing here yet. Vote for a guest and it shows up on this page." : `${displayName} has not done anything on dLogos yet.`;
}

function ActivityPanel({
  model,
  owner,
  rows,
  total,
  year,
}: {
  model: ProfilePageModel;
  owner: boolean;
  rows: UserActivity[];
  total: number;
  year: number;
}) {
  const hasMore = rows.length < total;
  return (
    <div className={s.rows}>
      {rows.length > 0 ? (
        rows.map((activity) => <ActivityRow key={activity.activity_id} activity={activity} year={year} />)
      ) : (
        <p className={e.empty}>{activityEmptyLine(model.displayName, owner)}</p>
      )}

      <ActivityMore
        load={loadFanActivityPages.bind(null, sectionTarget(model))}
        next={2}
        hasMore={hasMore}
        linkMaxPage={Math.min(ACTIVITY_LINK_MAX_PAGE, Math.ceil(total / ACTIVITY_PAGE_SIZE))}
      />
    </div>
  );
}

/**
 * Pages `from`..`to` of the feed, appended in place of the footer that asked for them: their
 * rows, then their own footer. "Show more" asks one page; only a `?activity_page=` arrival asks
 * more than one (every page after the first, once). The list ends on the feed's last page (a
 * short one, or the total reached): that footer has only "Show less".
 */
export async function FanActivityPages({ model, from, to }: { model: ProfilePageModel; from: number; to: number }) {
  const pages = await Promise.all(Array.from({ length: to - from + 1 }, (_, i) => model.data.fanActivity(from + i)));
  const total = Math.max(...pages.map((page) => page.total));
  const { year } = pages[0];
  const lastFull = pages[pages.length - 1].full;
  return (
    <>
      {pages.flatMap((page) => page.rows).map((activity) => (
        <ActivityRow key={activity.activity_id} activity={activity} year={year} />
      ))}
      <ActivityMore
        load={loadFanActivityPages.bind(null, sectionTarget(model))}
        next={to + 1}
        hasMore={lastFull && to * ACTIVITY_PAGE_SIZE < total}
      />
    </>
  );
}

const SPEAKER_PODCAST_PATTERN: string[] = [
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_NOMINATION_SHARE,
  USER_ACTIVITY_TYPE_TOPIC_CREATION,
  USER_ACTIVITY_TYPE_TOPIC_UPVOTE,
  USER_ACTIVITY_TYPE_TOPIC_SHARE,
  USER_ACTIVITY_TYPE_TOPIC_COMMENT,
];

type ActivityMarkRow = UserActivity & { nominee?: UserIdentity; speaker?: UserIdentity; podcast_image_url?: string; podcast_name?: string };

/** The row's marks after its icon: a person → show pair, one person or show, or none. */
function activityMarks(activity: UserActivity) {
  const a = activity as ActivityMarkRow;
  const speakerPodcast = SPEAKER_PODCAST_PATTERN.includes(activity.activity_type) && !!a.nominee;
  if (speakerPodcast) return { image: a.nominee?.image_url || undefined, name: generateDisplayName(a.nominee), speakerPodcast };
  if (activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE && a.speaker) {
    return { image: a.speaker.image_url || undefined, name: generateDisplayName(a.speaker), speakerPodcast };
  }
  if (activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_FAVORITE) return { image: a.podcast_image_url, name: a.podcast_name, speakerPodcast };
  return { image: undefined, name: undefined, speakerPodcast };
}

/** A phone's row text width (390 px: the container's 350 less the row's padding and icon), per mark; the line's font (`.rowLine`, the view's Author). */
const PHONE_ROW = { textPx: 274, markPx: 52, pairPx: 22 + 12 + 52, goPx: 28 };
const ROW_FONT: FitFont = { face: "author", weight: 400, size: 14.5 };

/**
 * The first page's extra wrapped lines on a phone, for the skeleton fit (`_lib/skeletonFit.ts`): each
 * row's line, `ActivityTitle` + description as plain text, its lines counted by `textFit` in its
 * width after the marks.
 */
export function activityExtraLinesOnPhone(rows: UserActivity[]): number {
  return rows.reduce((extra, activity) => {
    const { image, speakerPodcast } = activityMarks(activity);
    const a = activity as ActivityMarkRow;
    const marks = !image ? 0 : speakerPodcast && a.podcast_image_url ? PHONE_ROW.markPx + PHONE_ROW.pairPx : PHONE_ROW.markPx;
    const width = PHONE_ROW.textPx - marks - (activityLink(activity) !== "#" ? PHONE_ROW.goPx : 0);
    const text = [activityTitleText(activity), activityDescription(activity)].filter(Boolean).join(" ");
    return extra + lineCount(text, width, ROW_FONT) - 1;
  }, 0);
}

function ActivityRow({ activity, year }: { activity: UserActivity; year: number }) {
  const icon = activityIcon(activity);
  const Icon = icon.icon;
  const link = activityLink(activity);
  const a = activity as ActivityMarkRow;
  const { image, name, speakerPodcast } = activityMarks(activity);
  const description = activityDescription(activity);

  const content = (
    <>
      <div className={`w-10 h-10 ${icon.iconBg} rounded-full flex items-center justify-center flex-shrink-0`}>
        <Icon className={`w-5 h-5 ${icon.iconColor}`} />
      </div>
      {image &&
        (speakerPodcast && a.podcast_image_url ? (
          <>
            <PersonMark name={name || ""} imageUrl={image} size={40} className="ring-2 ring-dld-gold2" />
            <BlinkerArrow size="sm" duration={4000} />
            <ShowArt name={a.podcast_name} src={a.podcast_image_url} size={40} />
          </>
        ) : activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_FAVORITE ? (
          <ShowArt name={name} src={image} size={40} />
        ) : (
          <PersonMark
            name={name || ""}
            imageUrl={image}
            size={40}
            className={activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE ? "ring-2 ring-dld-gold2" : undefined}
          />
        ))}
      <div className={s.rowBody}>
        <p className={s.rowLine}>
          <ActivityTitle activity={activity} />
          {description && <span className="font-semibold"> {description}</span>}
        </p>
        <p className={s.rowWhen}>{when(activity.activity_timestamp, year)}</p>
      </div>
      {link !== "#" && <ExternalLink className={s.rowGo} aria-hidden="true" />}
    </>
  );

  return (
    <RowLink href={link} className={`${s.row} ${s.rowTight}`}>
      {content}
    </RowLink>
  );
}

/** A row's date; the year shows when it is not the one the read ran in. */
function when(timestamp: string, year: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== year ? "numeric" : undefined,
  });
}

/** A person's profile by slug, forced to the view the row implies; no slug, no link. */
function personHref(person: UserIdentity | undefined, view: "speaker" | "fan"): string | null {
  return person?.slug ? withProfileView(profileUrl(person.slug), view) : null;
}

/** `ActivityTitle` as plain text (the skeleton fit's wrap guess). */
function activityTitleText(activity: UserActivity): string {
  const a = activity as UserActivity & { nominee?: UserIdentity; referred_signer?: UserIdentity; amount?: number; topic_type?: string; topic_title?: string };
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return `Pledged $${a.amount}`;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return "Signed petition";
    case USER_ACTIVITY_TYPE_REFERRAL:
      return `Referred ${generateDisplayName(a.referred_signer)}`;
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return "Favorited podcast";
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return `Voted for ${generateDisplayName(a.nominee)} on`;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return "Favorited speaker";
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return `Shared nomination for ${generateDisplayName(a.nominee)} on`;
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return `Commented on topic "${a.topic_title}"${a.nominee ? ` for ${generateDisplayName(a.nominee)} on` : ""}`;
    default:
      return "Activity";
  }
}

function ActivityTitle({ activity }: { activity: UserActivity }) {
  const a = activity as UserActivity & {
    nominee?: UserIdentity;
    referred_signer?: UserIdentity;
    amount?: number;
    topic_type?: string;
    topic_title?: string;
  };
  const topicWord = a.topic_type === "question" ? "question" : "topic";
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return <>{`Pledged $${a.amount}`}</>;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return <>Signed petition</>;
    case USER_ACTIVITY_TYPE_REFERRAL: {
      // A link inside the row's link is invalid HTML; the referral names the person only.
      return <span>Referred {generateDisplayName(a.referred_signer)}</span>;
    }
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return <>Favorited podcast</>;
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return <>{`Voted for ${generateDisplayName(a.nominee)} on`}</>;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return <>Favorited speaker</>;
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return <>{`Shared nomination for ${generateDisplayName(a.nominee)} on`}</>;
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT: {
      const verb =
        activity.activity_type === USER_ACTIVITY_TYPE_TOPIC_CREATION
          ? "Created"
          : activity.activity_type === USER_ACTIVITY_TYPE_TOPIC_UPVOTE
            ? "Upvoted"
            : activity.activity_type === USER_ACTIVITY_TYPE_TOPIC_SHARE
              ? "Shared"
              : "Commented on";
      return (
        <span>
          {verb} {topicWord} <span className="font-semibold">&ldquo;{a.topic_title}&rdquo;</span>
          {a.nominee && <> for {generateDisplayName(a.nominee)} on</>}
        </span>
      );
    }
    default:
      return <>Activity</>;
  }
}

function activityDescription(activity: UserActivity): string {
  const a = activity as UserActivity & { petition_title?: string; podcast_name?: string; speaker?: UserIdentity };
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return `to ${a.petition_title}`;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
    case USER_ACTIVITY_TYPE_REFERRAL:
      return a.petition_title ?? "";
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return a.podcast_name ?? "";
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return generateDisplayName(a.speaker);
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return a.podcast_name || "";
    default:
      return "Activity";
  }
}

/**
 * Where a row goes — addressed by slug only. A nomination row links the App Router
 * nomination page by the nominee's slug; a row whose feed entry carries no slug
 * (`get_user_activity_feed` returns the nominee's handle, not their slug — a v2
 * gap) is not linked rather than guessed.
 */
function activityLink(activity: UserActivity): string {
  const a = activity as UserActivity & { podcast_slug?: string; nominee?: UserIdentity; speaker?: UserIdentity };
  const guest = () => (a.podcast_slug && a.nominee?.slug ? `/podcasts/${a.podcast_slug}/guests/${a.nominee.slug}` : "#");
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
    case USER_ACTIVITY_TYPE_REFERRAL:
      return "#"; // petition (campaign) pages are retired from the live site
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return `/podcasts/${a.podcast_slug}`;
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return guest();
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return personHref(a.speaker, "speaker") || "#";
    default:
      return "#";
  }
}

/** A row's link (`SiteLink`: the App Router twin when there is one); `#` renders a plain box. */
function RowLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  return href === "#" ? (
    <div className={className}>{children}</div>
  ) : (
    <SiteLink href={href} className={className}>
      {children}
    </SiteLink>
  );
}

function activityIcon(activity: UserActivity): { icon: React.ElementType; iconColor: string; iconBg: string } {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return { icon: DollarSign, iconColor: "text-green-600", iconBg: "bg-green-100 dark:bg-green-500/10" };
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return { icon: PenTool, iconColor: "text-purple-600", iconBg: "bg-purple-100 dark:bg-purple-500/10" };
    case USER_ACTIVITY_TYPE_REFERRAL:
      return { icon: Users, iconColor: "text-orange-600", iconBg: "bg-orange-100 dark:bg-orange-500/10" };
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return { icon: Headphones, iconColor: "text-purple-600", iconBg: "bg-purple-100 dark:bg-purple-500/10" };
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return { icon: Wand2, iconColor: "text-blue-600", iconBg: "bg-blue-100 dark:bg-blue-500/10" };
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return { icon: Star, iconColor: "text-yellow-600", iconBg: "bg-yellow-100 dark:bg-yellow-500/10" };
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return { icon: Share2, iconColor: "text-cyan-600", iconBg: "bg-cyan-100 dark:bg-cyan-500/10" };
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
      return { icon: Lightbulb, iconColor: "text-amber-500", iconBg: "bg-amber-100 dark:bg-amber-500/10" };
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
      return { icon: ChevronUp, iconColor: "text-emerald-600", iconBg: "bg-emerald-100 dark:bg-emerald-500/10" };
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
      return { icon: Share2, iconColor: "text-cyan-600", iconBg: "bg-cyan-100 dark:bg-cyan-500/10" };
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return { icon: MessageCircle, iconColor: "text-indigo-600", iconBg: "bg-indigo-100 dark:bg-indigo-500/10" };
    default:
      return { icon: Activity, iconColor: "text-gray-600", iconBg: "bg-gray-100 dark:bg-gray-500/10" };
  }
}
