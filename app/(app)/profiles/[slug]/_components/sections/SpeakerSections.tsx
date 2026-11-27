import { Activity, ExternalLink, Star, Users, Wand2, Podcast } from "lucide-react";
import Text from "@/components/ui/atoms/typography/Text";
import { USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE, USER_ACTIVITY_TYPE_SPEAKER_FAVORITE } from "@/constants";
import type { KOLActivity, UserIdentity } from "@/interfaces/petition";
import type { SpeakerShareSubject } from "@/lib/share/pageShareLogic";
import { withProfileView } from "@/lib/profile/viewOverride";
import { profileUrl } from "@/lib/seo/profileUrl";
import { formatNumber, generateDisplayName, getInitials } from "@/utils/utils";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { VoicesSection, loadVoicesEmbedsCached, type VoicesSubject } from "@/app/_shared/sections/voices";
import { PageShareSection } from "@/app/_shared/sections/share/PageShareSection";
import { sectionTarget } from "../../_lib/requestModel";
import { loadMediaBody } from "../../_lib/sectionActions";
import type { ProfilePageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { CampaignVoteRow } from "../islands/CampaignVote";
import type { ActivityCardFit } from "../../_lib/skeletonFit";
import { PROFILE_PAGE_LIMITS } from "@/lib/profile/pageLimits";

/**
 * The speaker view's smaller sections — server copies of `KOLProfileView`'s
 * regions (same markup and classes), each drawing its own frame only when it has
 * something to show (the Pages route hides topics and media when empty; its
 * activity and fans regions show an empty state, kept).
 */

// ─── Topics (campaigns) ──────────────────────────────────────────────────────

/**
 * "What Fans Want X To Talk About" — the speaker's active campaigns
 * (`CampaignTopicsSection` + `CampaignTopicCard`). The cards are server markup;
 * each card's bottom row is the `CampaignVoteRow` island (the voter is a
 * browser-held anonymous id). No campaigns → no section, as in the original.
 */
export async function TopicsSection({ model }: SectionProps) {
  const campaigns = await model.data.campaigns();
  if (campaigns.length === 0 || !model.xHandle) return null;
  const who = model.profile.first_name || "This Speaker";
  return (
    <SectionShell
      title={model.titleFor("topics") ?? `What Fans Want ${who} To Talk About`}
      subtitle={model.subtitleFor("topics") ?? "Topic demand attached to active campaigns and nominations"}
      stuckTitle="default"
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <div className="mb-0">
        <div className="rounded-xl border bg-card text-card-foreground shadow">
          <div className="p-6">
            <Text variant="h4" className="mb-4">
              {""}
            </Text>
            <div className="space-y-3">
              {campaigns.map((campaign) => {
                const voters = (campaign.voters ?? []).slice(0, 5);
                return (
                  // Not linked: the campaign (petition) page is retired from the live site.
                  <div key={campaign.id} className="block p-4 rounded-lg bg-gray-800/50">
                    <div className="mb-2">
                      <Text variant="bodyM" className="font-semibold text-white leading-tight">
                        {campaign.campaign_title}
                      </Text>
                    </div>
                    {campaign.campaign_hook && (
                      <Text variant="caption" className="text-gray-400 line-clamp-2 mb-4">
                        {campaign.campaign_hook}
                      </Text>
                    )}
                    <CampaignVoteRow
                      profileKey={model.xHandle!}
                      campaignSlug={campaign.campaign_slug}
                      speakerId={campaign.id}
                      voteCount={campaign.vote_count}
                      voters={voters.length}
                      avatars={voters.map((voter, index) => (
                        <HexagonVoterAvatar
                          key={voter.id}
                          src={voter.image_url}
                          initials={getInitials(voter.name)}
                          size="sm"
                          className={index > 0 ? "-ml-2" : ""}
                        />
                      ))}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </SectionShell>
  );
}

// ─── Media (shared Voices) ───────────────────────────────────────────────────

/** `NominationEmbeddedMediaSection` at `scope="speaker"`'s page size. */
export const MEDIA_PAGE_SIZE = PROFILE_PAGE_LIMITS.voices;

export function mediaSubject(model: ProfilePageModel): VoicesSubject {
  return { surface: "speaker", podcastId: null, profileId: model.profile.id, pair: null };
}

/**
 * "What People Are Saying" — this page's binding of the shared embedded-media
 * section (`app/_shared/sections/voices`) on the speaker's `show_on_speaker`
 * rows: media first, then links, and links alone under "Others" — which is
 * where the Pages route's separate "Dive Deeper" section's links now live (the
 * podcast page made the same call). Nothing approved → no section.
 */
/** Whether anything is approved for this speaker, from the content statement the section renders. */
export async function mediaHasContent(model: ProfilePageModel): Promise<boolean> {
  const { media, links } = await model.data.voices();
  return media.rows.length > 0 || links.rows.length > 0;
}

/** The section's default state from the content statement's first page, with its embeds (content tier). */
export async function MediaSection({ model }: SectionProps) {
  const data = await loadVoicesEmbedsCached(await model.data.voices());
  return (
    <VoicesSection
      subject={mediaSubject(model)}
      url={model}
      sectionId="voices"
      // The registry wrapper carries id="voices"; the shell keeps the Pages DOM id.
      anchorId="media"
      title={model.titleFor("voices") ?? "What People Are Saying"}
      subtitle={model.subtitleFor("voices") ?? "Voices already speaking out about this speaker."}
      pageSize={MEDIA_PAGE_SIZE}
      collapsible
      frameClassName={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
      action={loadMediaBody.bind(null, sectionTarget(model))}
      logPage="profile"
      cached
      data={data}
    />
  );
}

// ─── Recent activity ─────────────────────────────────────────────────────────

function actorOf(activity: KOLActivity): UserIdentity | undefined {
  if (activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE) return (activity as { voter?: UserIdentity }).voter;
  if (activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE) return (activity as { fan?: UserIdentity }).fan;
  return undefined;
}

/** Where a row goes: the show for a vote; nowhere for a favourite (the original links it to "#"). */
function activityHref(activity: KOLActivity): string | null {
  if (activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE) {
    const slug = (activity as { podcast_slug?: string }).podcast_slug;
    return slug ? `/podcasts/${slug}` : null;
  }
  return null;
}

/** What a Recent Activity card says (its plain title and semibold detail) and where it links: the card and the skeleton fit read it. */
function activityCardText(activity: KOLActivity): { actorName: string; vote: boolean; favorite: boolean; title: string; detail: string; href: string | null } {
  const actor = actorOf(activity);
  const actorName = actor ? generateDisplayName(actor) : "Someone";
  const vote = activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE;
  const favorite = activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE;
  const title = vote ? `${actorName} voted for` : favorite ? `Favorited by ${actorName}` : "Activity";
  const detail = (vote ? (activity as { podcast_name?: string }).podcast_name : "") ?? "";
  return { actorName, vote, favorite, title, detail, href: activityHref(activity) };
}

/** A card as the skeleton fit sizes it (`skeletonFit.ts` `activityBox`). */
export function activityCardFit(activity: KOLActivity): ActivityCardFit {
  const { title, detail, href } = activityCardText(activity);
  return { title, detail, link: !!href };
}

/**
 * "Recent Activity" — votes for the speaker and favourites of them
 * (`get_kol_activity_feed`, the hero ticker's read), the first ten.
 */
export async function ActivitySection({ model }: SectionProps) {
  const { feed: all, year } = await model.data.speakerActivity();
  const feed = all.slice(0, 10);
  return (
    <SectionShell
      title={model.titleFor("activity") ?? "Recent Activity"}
      subtitle={model.subtitleFor("activity") ?? "Fresh community actions around this speaker"}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      {feed.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {feed.map((activity) => {
            const actor = actorOf(activity);
            const { actorName, vote, favorite, title, detail: description, href } = activityCardText(activity);
            const Icon = vote ? Wand2 : favorite ? Star : Podcast;
            const iconColor = vote ? "text-dld-violet" : favorite ? "text-yellow-500" : "text-dld-violet";
            const iconBg = vote ? "bg-blue-100 dark:bg-blue-500/10" : favorite ? "bg-yellow-100 dark:bg-yellow-500/10" : "bg-purple-100 dark:bg-purple-500/10";
            const date = new Date(activity.activity_timestamp);
            const body = (
              <>
                <HexagonVoterAvatar src={actor?.image_url} initials={getInitials(actorName)} size="md" />
                <div className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${iconBg}`}>
                  <Icon className={`h-3 w-3 ${iconColor}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-900 dark:text-gray-100">
                    {title}
                    {description && <span className="font-semibold"> {description}</span>}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {date.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: date.getFullYear() !== year ? "numeric" : undefined,
                    })}
                  </p>
                </div>
                {href && <ExternalLink className="h-4 w-4 shrink-0 text-gray-400 opacity-0 transition-opacity group-hover:opacity-100" />}
              </>
            );
            const cls =
              "group flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:hover:bg-dld-white/[0.05]";
            return href ? (
              <SiteLink key={activity.activity_id} href={href} className={cls}>
                {body}
              </SiteLink>
            ) : (
              <div key={activity.activity_id} className={cls}>
                {body}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 py-12 text-center dark:border-white/[0.06]">
          <Activity className="h-8 w-8 text-gray-400 dark:text-gray-600" />
          <p className="text-sm text-gray-400 dark:text-gray-600">No activity yet</p>
        </div>
      )}
    </SectionShell>
  );
}

// ─── Featured Fans ───────────────────────────────────────────────────────────

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-xs font-bold text-gray-950">{rank}</span>;
  if (rank === 2) return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-gray-300 via-gray-100 to-gray-400 text-xs font-bold text-gray-950">{rank}</span>;
  if (rank === 3) return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-xs font-bold text-white">{rank}</span>;
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-gray-100 text-xs font-bold text-gray-500 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400">
      {rank}
    </span>
  );
}

/**
 * "Featured Fans" — the speaker's top signers (`TopFansSection`). A public fan
 * links to their profile as a fan (`?v=fan`: the context is their backing);
 * private ones are "Anonymous", as the original.
 */
export async function FansSection({ model }: SectionProps) {
  const fans = await model.data.topFans();
  return (
    <SectionShell
      title={model.titleFor("community") ?? "Featured Fans"}
      subtitle={model.subtitleFor("community") ?? "People repeatedly backing this speaker across podcast nominations"}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      {fans.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 dark:border-dld-white/5 dark:bg-dld-white/[0.02]">
                <th className="w-12 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">#</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Fan</th>
                <th className="w-28 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Signatures</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
              {fans.map((fan, index) => {
                const name = fan.is_public ? fan.display_name : "Anonymous";
                const key = fan.is_public ? fan.signer?.slug || null : null;
                const person = (
                  <div className="flex items-center gap-3">
                    <HexagonVoterAvatar src={fan.signer?.image_url} initials={getInitials(name)} size="sm" />
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{name}</p>
                    </div>
                  </div>
                );
                return (
                  <tr key={fan.signer_id || `fan-${index}`} className="transition-colors hover:bg-gray-50 dark:hover:bg-dld-white/[0.02]">
                    <td className="px-4 py-3">
                      <RankBadge rank={index + 1} />
                    </td>
                    <td className="px-4 py-3">{key ? <SiteLink href={withProfileView(profileUrl(key), "fan")}>{person}</SiteLink> : person}</td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-sm font-bold text-dld-violet">{formatNumber(fan.signature_count || 0)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 py-12 text-center dark:border-white/[0.06]">
          <Users className="h-8 w-8 text-gray-400 dark:text-gray-600" />
          <p className="text-sm text-gray-400 dark:text-gray-600">No fans yet</p>
        </div>
      )}
    </SectionShell>
  );
}

// ─── Share ───────────────────────────────────────────────────────────────────

/** "Share this speaker" — the shared share section for a speaker subject. */
export function ShareSection({ model }: SectionProps) {
  const { profile } = model;
  const subject: SpeakerShareSubject = {
    kind: "speaker",
    profileId: profile.id,
    slug: model.identifier,
    xHandle: profile.x_handle,
    name: model.displayName,
    // Raw column on purpose: the register resolves a bare filename against the avatars bucket (g66).
    imageUrl: profile.image_url,
  };
  return (
    <PageShareSection
      subject={subject}
      origin={model.origin}
      title={model.titleFor("share")}
      subtitle={model.subtitleFor("share")}
    />
  );
}

// ─── Pinned: Find more speakers ──────────────────────────────────────────────

/** Not a manifest section (not admin-manageable) — always renders last. */
export function FindMoreSpeakers() {
  return (
    <section className={SECTION_FRAME}>
      <div className={SECTION_CONTAINER}>
        <div className="rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300 p-6 text-center sm:p-8">
          <p className="font-author text-2xl font-bold text-gray-900 dark:text-white">Find more speakers shaping the next conversation</p>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-gray-500 dark:text-gray-400">Explore live guest demand signals from the wider dLogos community.</p>
          <SiteLink
            href="/speakers"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-dld-violet px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-dld-violet/90"
          >
            Explore Speakers
            <ExternalLink className="h-3.5 w-3.5" />
          </SiteLink>
        </div>
      </div>
    </section>
  );
}
