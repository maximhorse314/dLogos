import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  defaultAreasForRole, defaultStudioSettings, fansToCsv, moveSection, PERMISSION_GROUPS, pushRecentSearch,
  rankFans, sortEpisodesForDisplay,
} from "./studioLogic";
import type {
  BeneficiaryOption, Cause, ChecklistItem, EpisodeRow, FanRow, GuestRequest, GuestStatus,
  Integration, MemberAccess, Milestone, PageSection, ProposalDecision, SocialLink, Sponsor,
  SponsorReview, SponsorStatus, StatPeriod, StudioData, TeamMember, TeamRole, TopicRow,
} from "./types";
import type {
  EpisodeFilter, FanFilter, GuestQuery, StudioFocusMode, StudioQuery, TopicStateFilter,
} from "./studioLogic";
import { resolveEpisodeQuery, resolveFanQuery, resolveGuestQuery, resolveTopicQuery } from "./studioLogic";

/** What the Add sponsor form collects. */
export interface NewSponsorInput {
  name: string;
  status: SponsorStatus;
  surfaces: string[];
  notes: string;
}

/**
 * The studio's whole client-side state machine. One hook, plain useState per
 * concern (the usePot precedent) — the page calls it once and threads the
 * returned object into every tab, so switching tabs never loses work.
 *
 * Nothing here writes anywhere: no fetches, no storage, no analytics.
 *
 * Toasts live here only for actions whose outcome is NOT otherwise visible
 * (a blocked cause toggle, a CSV that leaves as a file, a save that clears a
 * bar). Actions that visibly change a row — guest status, topic state — toast
 * from the tab that owns the row, so the message can name what the user
 * actually clicked without this hook knowing about copy.
 */

export const MAX_CAUSES = 3;

/** The setup step the vote-widget switch owns. See setWidgetConnected. */
const WIDGET_CHECKLIST_ID = "c4";

/** "marta.ferreira@x.com" → "Marta Ferreira", so an invite row isn't a raw address. */
function nameFromEmail(email: string): string {
  return (email.split("@")[0] ?? "")
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ") || email;
}
const MIN_MILESTONE_CENTS = 10000;
/** Simulated worker latency for the transcription demo. */
const TRANSCRIBE_MS = 2500; // $100 — mirrors the Pledges-tab form's floor.

export interface StudioState {
  data: StudioData;

  period: StatPeriod;
  setPeriod(p: StatPeriod): void;

  guests: GuestRequest[];
  setGuestStatus(id: string, s: GuestStatus): void;
  openGuestId: string | null;
  openGuest(id: string | null): void;
  /**
   * Opens the drawer scrolled to the composer. Held here rather than as a
   * drawer-local flag because the caller is the CARD, which unmounts nothing:
   * the drawer has to be told what the click was for.
   */
  openGuestOutreach(id: string): void;
  guestDrawerFocus: "outreach" | null;
  clearGuestDrawerFocus(): void;
  /**
   * Amplify's "call for dialogue": the host opens a request themselves. It
   * lands in the SAME pipeline the audience's requests land in, at zero votes.
   *
   * Returns the new request's id, or null when it was refused, so a caller can
   * carry straight on into that request's drawer. A bare boolean would have
   * forced the caller to find the row back by name, which breaks the moment two
   * people share one.
   */
  startNomination(name: string, whyNow: string): string | null;
  startedNominationIds: string[];

  /** Sponsors, including any added this session. */
  sponsors: Sponsor[];
  addSponsor(input: NewSponsorInput): boolean;
  /**
   * Which sponsor's relationship modal is open. Held here rather than in the
   * tab because studio search opens it from the shell, which does not know the
   * tab is even mounted yet.
   */
  openSponsorId: string | null;
  openSponsor(id: string | null): void;
  /**
   * Reviews of finished sponsorships, by sponsor id. A review is the host's,
   * not the sponsor's, so it carries its own visibility switch.
   */
  sponsorReviews: Record<string, SponsorReview>;
  rateSponsor(id: string, name: string, review: SponsorReview): void;
  /** Inbound proposals the host has answered. Absent id = still waiting. */
  proposalDecisions: Record<string, ProposalDecision>;
  decideProposal(id: string, brand: string, nomination: string, decision: ProposalDecision): void;

  /**
   * How Overview is weighted. A smaller show leads with who it could reach
   * rather than with overnight activity it does not have yet.
   */
  focusMode: StudioFocusMode;
  setFocusMode(m: StudioFocusMode): void;

  /** Settings switches, by id. Prototype state: nothing is enforced. */
  studioSettings: Record<string, boolean>;
  toggleSetting(id: string, label: string): void;

  /** This session's studio searches, newest first. */
  recentSearches: string[];
  recordSearch(query: string): void;

  /** Network: shows this studio has reached out to. Survives tab switches. */
  connectedPeerIds: string[];
  connectPeer(id: string, name: string): void;

  /**
   * Inbound notices the team has acted on. Held HERE rather than in the tab:
   * acting on a notice navigates away from Notifications, which unmounts it,
   * so tab-local state would forget the row the instant it was handled.
   */
  handledNoticeIds: string[];
  markNoticeHandled(id: string): void;

  /**
   * Needs-attention rows the team has finished with. Kept as ids rather than
   * as a mutation of the underlying row, because "I have looked at this" is a
   * different fact from "this guest is now contacted", and conflating them
   * would move a guest through the pipeline for reading about them.
   */
  completedAttentionIds: string[];
  completeAttentionItem(id: string, label: string): void;

  /** Tools the show has connected this session. */
  integrations: Integration[];
  toggleIntegration(id: string): void;
  requestIntegration(name: string): boolean;

  /** Per-teammate access. Absent id = the role's defaults. */
  memberAccess: Record<string, MemberAccess>;
  accessFor(memberId: string): MemberAccess;
  setMemberAccess(memberId: string, name: string, access: MemberAccess): void;

  /** Ranked by fanScore. Memoized so row order can't churn between renders. */
  fans: FanRow[];
  openFanId: string | null;
  openFan(id: string | null): void;
  exportFansCsv(): void;

  /** The causes on this show's list, including any adopted this session. */
  causes: Cause[];
  selectedCauseIds: string[];
  toggleCause(id: string): void;
  /** Adopt a directory entry. Returns false when it is already on the list. */
  adoptBeneficiary(option: BeneficiaryOption): boolean;
  /** Ask dLogos to vet a name that is not in the directory. */
  requestBeneficiary(name: string): boolean;

  milestones: Milestone[];
  /** `nominationId` null puts the rung on the show-wide ladder. */
  addMilestone(thresholdCents: number, reward: string, nominationId: string | null): void;
  removeMilestone(id: string): void;

  /** Causes whose "why" has been recorded on video this session. */
  recordedCauseVideoIds: string[];
  recordCauseVideo(id: string, causeName: string): void;

  topics: TopicRow[];
  setTopicState(id: string, s: TopicRow["state"]): void;
  /** The topic whose detail modal is open. Opened from the tab or from search. */
  openTopicId: string | null;
  openTopic(id: string | null): void;
  topicSearch: string;
  setTopicSearch(v: string): void;
  topicQuery: StudioQuery<TopicStateFilter>;
  /** Grouped-by-guest cards (a comment tree) or a flat database table. */
  topicView: "cards" | "table";
  setTopicView(v: "cards" | "table"): void;
  /**
   * Where a featured topic was placed, by topic id. Featuring without naming
   * the surface is the v1 bug: the host could not tell where it went.
   */
  topicSurfaces: Record<string, string>;
  featureTopicOn(id: string, surfaceLabel: string): void;
  unfeatureTopic(id: string): void;

  sections: PageSection[];
  toggleSection(id: string): void;
  reorderSection(id: string, dir: -1 | 1): void;

  heroTitle: string;
  setHeroTitle(v: string): void;
  heroDescription: string;
  setHeroDescription(v: string): void;

  socialLinks: SocialLink[];
  addSocialLink(platform: string, url: string): void;
  removeSocialLink(id: string): void;

  boostEnabled: boolean;
  setBoostEnabled(v: boolean): void;
  pledgeEnabled: boolean;
  setPledgeEnabled(v: boolean): void;

  checklist: ChecklistItem[];
  toggleChecklist(id: string): void;

  /** Shared by the onboarding wizard's Team step and the Grow tab's card. */
  team: TeamMember[];
  inviteTeamMember(email: string): boolean;

  /** Episodes in display order (pinned first). */
  episodes: EpisodeRow[];
  episodeSearch: string;
  setEpisodeSearch(v: string): void;
  episodeQuery: StudioQuery<EpisodeFilter>;
  pinnedEpisodeId: string | null;
  transcribingId: string | null;
  toggleEpisodeFeatured(id: string): void;
  toggleEpisodeHidden(id: string): void;
  pinEpisode(id: string): void;
  generateTranscription(id: string): void;
  /** Episodes v2: database view + the record drawer, same shape as guests. */
  episodeView: "cards" | "table";
  setEpisodeView(v: "cards" | "table"): void;
  openEpisodeId: string | null;
  openEpisode(id: string | null): void;

  /** Guests v2: database view + simulated natural-language search. */
  guestView: "cards" | "table";
  setGuestView(v: "cards" | "table"): void;
  guestSearch: string;
  setGuestSearch(v: string): void;
  guestQuery: GuestQuery;

  fanSearch: string;
  setFanSearch(v: string): void;
  fanQuery: StudioQuery<FanFilter>;

  /**
   * The vote widget's own state. Default OFF: a host arrives before they have
   * installed anything, and a studio that opens claiming a live integration
   * would be lying about the one thing this section exists to get done.
   */
  widgetConnected: boolean;
  setWidgetConnected(v: boolean): void;

  /** Fans v2: the suggested-messages deck. Decisions persist, and reverse. */
  scheduledMessageIds: string[];
  skippedMessageIds: string[];
  scheduleMessage(id: string, fanName: string): void;
  skipMessage(id: string): void;
  /** Back to pending. A skip must never be the end of a suggestion. */
  restoreMessage(id: string, fanName: string): void;

  /** Network intros requested this session; survives tab switches. */
  requestedIntroIds: string[];
  requestIntro(id: string, brandName: string): void;

  pageDirty: boolean;
  savePage(): void;
}

export function useStudio(data: StudioData): StudioState {
  const [period, setPeriod] = useState<StatPeriod>("30d");

  const [guests, setGuests] = useState<GuestRequest[]>(data.guests);
  const [openGuestId, setOpenGuestId] = useState<string | null>(null);
  const [guestDrawerFocus, setGuestDrawerFocus] = useState<"outreach" | null>(null);
  const [startedNominationIds, setStartedNominationIds] = useState<string[]>([]);
  const [sponsors, setSponsors] = useState<Sponsor[]>(data.sponsors);
  const [openSponsorId, setOpenSponsorId] = useState<string | null>(null);
  const [sponsorReviews, setSponsorReviews] = useState<Record<string, SponsorReview>>({});
  const [proposalDecisions, setProposalDecisions] = useState<Record<string, ProposalDecision>>({});
  const [focusMode, setFocusModeState] = useState<StudioFocusMode>("default");
  const [studioSettings, setStudioSettings] = useState<Record<string, boolean>>(defaultStudioSettings);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [connectedPeerIds, setConnectedPeerIds] = useState<string[]>([]);
  const [handledNoticeIds, setHandledNoticeIds] = useState<string[]>([]);
  const [completedAttentionIds, setCompletedAttentionIds] = useState<string[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>(data.integrations);
  const [memberAccess, setMemberAccessState] = useState<Record<string, MemberAccess>>({});

  const [openFanId, setOpenFanId] = useState<string | null>(null);

  const [causes, setCauses] = useState<Cause[]>(data.causes);
  const [selectedCauseIds, setSelectedCauseIds] = useState<string[]>(data.selectedCauseIds);
  const [milestones, setMilestones] = useState<Milestone[]>(data.milestones);
  const [recordedCauseVideoIds, setRecordedCauseVideoIds] = useState<string[]>(
    data.causes.filter((c) => c.videoRecorded).map((c) => c.id)
  );
  const [topics, setTopics] = useState<TopicRow[]>(data.topics);
  const [openTopicId, setOpenTopicId] = useState<string | null>(null);
  const [topicSearch, setTopicSearch] = useState("");
  const [topicView, setTopicView] = useState<"cards" | "table">("cards");
  const [topicSurfaces, setTopicSurfaces] = useState<Record<string, string>>({});

  const [sections, setSections] = useState<PageSection[]>(data.pageSections);
  const [heroTitle, setHeroTitleState] = useState(data.heroTitle);
  const [heroDescription, setHeroDescriptionState] = useState(data.heroDescription);
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(data.socialLinks);
  const [boostEnabled, setBoostEnabledState] = useState(data.boostEnabled);
  const [pledgeEnabled, setPledgeEnabledState] = useState(data.pledgeEnabled);
  const [pageDirty, setPageDirty] = useState(false);

  const [checklist, setChecklist] = useState<ChecklistItem[]>(data.checklist);
  const [team, setTeam] = useState<TeamMember[]>(data.team);
  const [requestedIntroIds, setRequestedIntroIds] = useState<string[]>([]);
  const [guestView, setGuestView] = useState<"cards" | "table">("cards");
  const [guestSearch, setGuestSearch] = useState("");
  const [fanSearch, setFanSearch] = useState("");
  const [episodeSearch, setEpisodeSearch] = useState("");
  const [episodeView, setEpisodeView] = useState<"cards" | "table">("cards");
  const [openEpisodeId, setOpenEpisodeId] = useState<string | null>(null);
  const [widgetConnected, setWidgetConnectedState] = useState(false);
  const [scheduledMessageIds, setScheduledMessageIds] = useState<string[]>([]);
  const [skippedMessageIds, setSkippedMessageIds] = useState<string[]>([]);
  const [episodeRows, setEpisodeRows] = useState<EpisodeRow[]>(data.episodes);
  const [pinnedEpisodeId, setPinnedEpisodeId] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);

  // Monotonic counters rather than Math.random(): a random id generated during
  // render would differ between server and client (team gotcha g19).
  const idSeq = useRef(0);
  const nextId = useCallback((prefix: string) => `${prefix}-${++idSeq.current}`, []);

  const fans = useMemo(() => rankFans(data.fans), [data.fans]);
  const guestQuery = useMemo(() => resolveGuestQuery(guestSearch), [guestSearch]);
  const fanQuery = useMemo(() => resolveFanQuery(fanSearch), [fanSearch]);
  const topicQuery = useMemo(() => resolveTopicQuery(topicSearch), [topicSearch]);
  const episodeQuery = useMemo(() => resolveEpisodeQuery(episodeSearch), [episodeSearch]);
  const episodes = useMemo(
    () => sortEpisodesForDisplay(episodeRows, pinnedEpisodeId),
    [episodeRows, pinnedEpisodeId]
  );

  const setGuestStatus = useCallback((id: string, status: GuestStatus) => {
    setGuests((prev) => prev.map((g) => (g.id === id ? { ...g, status } : g)));
  }, []);

  const openGuestOutreach = useCallback((id: string) => {
    setGuestDrawerFocus("outreach");
    setOpenGuestId(id);
  }, []);

  const clearGuestDrawerFocus = useCallback(() => setGuestDrawerFocus(null), []);

  const completeAttentionItem = useCallback((id: string, label: string) => {
    setCompletedAttentionIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast.success(`Done: ${label}`);
  }, []);

  const toggleIntegration = useCallback((id: string) => {
    setIntegrations((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        toast.success(i.connected ? `${i.name} disconnected` : `${i.name} connected`, {
          description: "Prototype: no account is authorised and nothing is read.",
        });
        return { ...i, connected: !i.connected };
      })
    );
  }, []);

  const requestIntegration = useCallback(
    (name: string): boolean => {
      const clean = name.trim();
      if (!clean) {
        toast.error("Name the tool you want connected.");
        return false;
      }
      if (integrations.some((i) => i.name.toLowerCase() === clean.toLowerCase())) {
        toast.error(`${clean} is already on this list.`);
        return false;
      }
      toast.success(`Requested: ${clean}`, { description: "We build the ones that get asked for most." });
      return true;
    },
    [integrations]
  );

  const accessFor = useCallback(
    (memberId: string): MemberAccess => {
      const stored = memberAccess[memberId];
      if (stored) return stored;
      // Derive from the roster's own role so an untouched member reads the
      // same before and after the modal is opened: an invited teammate has no
      // role yet, so they start as an Editor rather than as nothing.
      const member = team.find((m) => m.id === memberId);
      const role: TeamRole =
        member?.role === "Producer" ? "Producer" : member?.role === "Owner" ? "Owner" : "Editor";
      return { role, areas: defaultAreasForRole(role) };
    },
    [memberAccess, team]
  );

  const setMemberAccess = useCallback((memberId: string, name: string, access: MemberAccess) => {
    setMemberAccessState((prev) => ({ ...prev, [memberId]: access }));
    toast.success(`Access saved for ${name}`, {
      description: `${access.role}, ${access.areas.length} of ${PERMISSION_GROUPS.length} areas. Prototype: nothing is enforced.`,
    });
  }, []);

  /**
   * A host-opened request enters the pipeline at zero votes and status "new",
   * exactly like one the audience opened. Anything else would let the studio
   * quietly rank the host's own picks above the audience's.
   */
  const startNomination = useCallback(
    (name: string, whyNow: string): string | null => {
      const clean = name.trim();
      if (!clean) {
        toast.error("Name the person you want on the show.");
        return null;
      }
      if (guests.some((g) => g.name.toLowerCase() === clean.toLowerCase())) {
        toast.error(`${clean} is already on your board.`);
        return null;
      }
      const id = nextId("g-own");
      setGuests((prev) => [
        {
          id,
          name: clean,
          handle: null,
          imageUrl: null,
          bio: whyNow.trim() || "Opened from the studio. No reason given yet.",
          votes: 0,
          votesThisWeek: 0,
          votesTrend: [0, 0, 0, 0, 0, 0, 0, 0],
          questionsTrend: [0, 0, 0, 0, 0, 0, 0, 0],
          status: "new",
          topQuestions: [],
          topVoters: [],
          dossier: null,
          appearances: [],
          nominationUrl: `https://dlogos.xyz/podcasts/${data.podcast.slug}`,
          isReal: false,
          voteSources: [],
        },
        ...prev,
      ]);
      setStartedNominationIds((prev) => [...prev, id]);
      toast.success(`Request open: ${clean}`, {
        description: "It is on your board at zero votes, the same as one your audience opened.",
      });
      return id;
    },
    [guests, nextId, data.podcast.slug]
  );

  const addSponsor = useCallback(
    (input: NewSponsorInput): boolean => {
      const clean = input.name.trim();
      if (!clean) {
        toast.error("Name the sponsor.");
        return false;
      }
      if (sponsors.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
        toast.error(`${clean} is already on your list.`);
        return false;
      }
      setSponsors((prev) => [
        ...prev,
        {
          id: nextId("sp"),
          name: clean,
          category: input.status === "active" ? "Added by you" : "On your wish list",
          since: input.status === "active" ? String(new Date().getFullYear()) : "not yet",
          logoSrc: null,
          isReal: false,
          status: input.status,
          surfaces: input.surfaces,
          notes: input.notes.trim() || null,
          relationship: { supported: [], considering: [], invited: [] },
          // Terms are agreed, not typed into a form: a sponsor added here has
          // none yet, and an empty deal block says so rather than showing $0.
          deal: null,
        },
      ]);
      toast.success(
        input.status === "active" ? `${clean} added as a sponsor` : `${clean} added to your wish list`,
        { description: "Prototype: nothing is sent to them." }
      );
      return true;
    },
    [sponsors, nextId]
  );

  /**
   * A finished sponsorship, reviewed. The visibility switch is part of the
   * review rather than a separate action: a note the sponsor can read and one
   * only the team can read are different pieces of writing, so the host has to
   * have decided which one they wrote before it is saved.
   */
  const rateSponsor = useCallback((id: string, name: string, review: SponsorReview) => {
    setSponsorReviews((prev) => ({ ...prev, [id]: review }));
    toast.success(`Review saved for ${name}`, {
      description: review.visibleToSponsor
        ? `${review.rating} of 5, and they can read it. Prototype: nothing is sent.`
        : `${review.rating} of 5, visible to your team only.`,
    });
  }, []);

  const decideProposal = useCallback(
    (id: string, brand: string, nomination: string, decision: ProposalDecision) => {
      setProposalDecisions((prev) => ({ ...prev, [id]: decision }));
      if (decision === "accepted") {
        toast.success(`${brand} accepted on ${nomination}`, {
          description: "Prototype: the real studio drafts the agreement and puts their name on the campaign page.",
        });
      } else {
        toast(`${brand} declined`, { description: "They are told, and the request stays open to other sponsors." });
      }
    },
    []
  );

  const setFocusMode = useCallback((mode: StudioFocusMode) => {
    setFocusModeState(mode);
    toast(mode === "smaller" ? "Overview set for a smaller show" : "Overview back to the full read", {
      description:
        mode === "smaller"
          ? "Reach and zeitgeist lead. Live activity is still here, folded away."
          : "Live activity leads again.",
    });
  }, []);

  const toggleSetting = useCallback((id: string, label: string) => {
    setStudioSettings((prev) => {
      const next = !prev[id];
      toast(next ? `On: ${label}` : `Off: ${label}`, {
        description: "Prototype: settings are remembered for this session only.",
      });
      return { ...prev, [id]: next };
    });
  }, []);

  const recordSearch = useCallback((query: string) => {
    setRecentSearches((prev) => pushRecentSearch(prev, query));
  }, []);

  const markNoticeHandled = useCallback((id: string) => {
    setHandledNoticeIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const connectPeer = useCallback((id: string, name: string) => {
    setConnectedPeerIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast.success(`Request sent to ${name}`, {
      description: "Prototype: the other host sees it in their own studio.",
    });
  }, []);

  const exportFansCsv = useCallback(() => {
    const csv = fansToCsv(fans);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.podcast.slug}-fans.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${fans.length} fans to CSV`, {
      description: "Names, emails and contribution counts. Treat it like the gift it is.",
    });
  }, [fans, data.podcast.slug]);

  const toggleCause = useCallback((id: string) => {
    setSelectedCauseIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          toast.error("Keep at least one cause. Pledges need a destination.");
          return prev;
        }
        return prev.filter((c) => c !== id);
      }
      if (prev.length >= MAX_CAUSES) {
        toast.error(`Pick up to ${MAX_CAUSES} causes.`, {
          description: "Deselect one first. Fans should be able to tell where their money lands.",
        });
        return prev;
      }
      return [...prev, id];
    });
  }, []);

  /**
   * Adopt a directory entry. It arrives UNVERIFIED: dLogos confirms the
   * destination account before money can reach it, and showing a verified
   * check on something nobody has checked would be the one lie this screen
   * cannot afford. It is selectable immediately, which is the point.
   */
  const adoptBeneficiary = useCallback(
    (option: BeneficiaryOption): boolean => {
      if (causes.some((c) => c.name.toLowerCase() === option.name.toLowerCase())) {
        toast.error(`${option.name} is already on your list.`);
        return false;
      }
      setCauses((prev) => [
        ...prev,
        {
          id: nextId("cause"),
          name: option.name,
          mission: option.mission,
          // Carried, not dropped: the directory row's whole claim to being
          // real is the nonprofits behind it, and a cause that loses them on
          // adoption would look invented the moment it lands on the list.
          orgs: option.orgs,
          verified: false,
          why: null,
          videoRecorded: false,
          posts: [],
        },
      ]);
      toast.success(`${option.name} added to your causes`, {
        description: "Select it to make it a destination. We verify the account before money moves.",
      });
      return true;
    },
    [causes, nextId]
  );

  const requestBeneficiary = useCallback(
    (name: string): boolean => {
      const clean = name.trim();
      if (!clean) {
        toast.error("Name the organisation you want to support.");
        return false;
      }
      toast.success(`Requested: ${clean}`, {
        description: "We vet every partner before money moves.",
      });
      return true;
    },
    []
  );

  const addMilestone = useCallback(
    (thresholdCents: number, reward: string, nominationId: string | null) => {
      if (thresholdCents < MIN_MILESTONE_CENTS || !reward.trim()) return;
      setMilestones((prev) =>
        [...prev, { id: nextId("m"), thresholdCents, reward: reward.trim(), nominationId }].sort(
          (a, b) => a.thresholdCents - b.thresholdCents
        )
      );
      toast.success("Milestone added. Fans will see what you'll unlock.");
    },
    [nextId]
  );

  const removeMilestone = useCallback((id: string) => {
    setMilestones((prev) => prev.filter((m) => m.id !== id));
    toast("Milestone removed.");
  }, []);

  const recordCauseVideo = useCallback((id: string, causeName: string) => {
    setRecordedCauseVideoIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast.success(`Video recorded for ${causeName}`, {
      description: "Prototype: the camera opens here in the real studio.",
    });
  }, []);

  const setTopicState = useCallback((id: string, state: TopicRow["state"]) => {
    setTopics((prev) => prev.map((t) => (t.id === id ? { ...t, state } : t)));
  }, []);

  const featureTopicOn = useCallback((id: string, surfaceLabel: string) => {
    setTopics((prev) => prev.map((t) => (t.id === id ? { ...t, state: "featured" } : t)));
    setTopicSurfaces((prev) => ({ ...prev, [id]: surfaceLabel }));
  }, []);

  /** Drops the surface with the state: a topic off the page is placed nowhere. */
  const unfeatureTopic = useCallback((id: string) => {
    setTopics((prev) => prev.map((t) => (t.id === id ? { ...t, state: "normal" } : t)));
    setTopicSurfaces((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const toggleSection = useCallback((id: string) => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)));
    setPageDirty(true);
  }, []);

  const reorderSection = useCallback((id: string, dir: -1 | 1) => {
    setSections((prev) => {
      const next = moveSection(prev, id, dir);
      // moveSection returns the same reference at the bounds, so a no-op move
      // must not mark the page dirty.
      if (next !== prev) setPageDirty(true);
      return next;
    });
  }, []);

  const setHeroTitle = useCallback((v: string) => {
    setHeroTitleState(v);
    setPageDirty(true);
  }, []);

  const setHeroDescription = useCallback((v: string) => {
    setHeroDescriptionState(v);
    setPageDirty(true);
  }, []);

  const addSocialLink = useCallback(
    (platform: string, url: string) => {
      setSocialLinks((prev) => [...prev, { id: nextId("s"), platform, url }]);
      setPageDirty(true);
    },
    [nextId]
  );

  const removeSocialLink = useCallback((id: string) => {
    setSocialLinks((prev) => prev.filter((s) => s.id !== id));
    setPageDirty(true);
  }, []);

  const setBoostEnabled = useCallback((v: boolean) => {
    setBoostEnabledState(v);
    setPageDirty(true);
  }, []);

  const setPledgeEnabled = useCallback((v: boolean) => {
    setPledgeEnabledState(v);
    setPageDirty(true);
  }, []);

  const toggleChecklist = useCallback((id: string) => {
    setChecklist((prev) => prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c)));
  }, []);

  /**
   * Connecting the widget and ticking "Install the vote widget" on the setup
   * checklist are the same fact, so one switch owns both. SET, never toggle:
   * a toggle would turn the step off again if a host reconnected.
   */
  const setWidgetConnected = useCallback((v: boolean) => {
    setWidgetConnectedState(v);
    setChecklist((prev) => prev.map((c) => (c.id === WIDGET_CHECKLIST_ID ? { ...c, done: v } : c)));
  }, []);

  const inviteTeamMember = useCallback(
    (email: string): boolean => {
      const clean = email.trim();
      // Deliberately loose: this rejects obvious typos without pretending to
      // validate deliverability, which no regex can do.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        toast.error("That doesn't look like an email address.");
        return false;
      }
      if (team.some((m) => m.email.toLowerCase() === clean.toLowerCase())) {
        toast.error("They're already on your team.");
        return false;
      }
      setTeam((prev) => [
        ...prev,
        { id: nextId("tm"), name: nameFromEmail(clean), role: "Invited", email: clean, pending: true },
      ]);
      toast.success(`Invite sent to ${clean}`, { description: "They'll get their own studio login." });
      return true;
    },
    [team, nextId]
  );

  const patchEpisode = useCallback((id: string, patch: Partial<EpisodeRow>) => {
    setEpisodeRows((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const toggleEpisodeFeatured = useCallback((id: string) => {
    setEpisodeRows((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        toast.success(e.featured ? "Removed from featured" : "Featured on your page");
        return { ...e, featured: !e.featured };
      })
    );
  }, []);

  const toggleEpisodeHidden = useCallback((id: string) => {
    setEpisodeRows((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        toast.success(e.hidden ? "Visible again" : "Hidden from your page");
        return { ...e, hidden: !e.hidden };
      })
    );
  }, []);

  /** One pin at a time — pinning a second episode releases the first. */
  const pinEpisode = useCallback(
    (id: string) => {
      setPinnedEpisodeId((prev) => {
        if (prev === id) {
          toast("Unpinned.");
          return null;
        }
        const displaced = prev ? episodeRows.find((e) => e.id === prev) : null;
        toast.success("Pinned to the top of your page", {
          description: displaced ? `“${displaced.title}” is no longer pinned.` : undefined,
        });
        return id;
      });
    },
    [episodeRows]
  );

  /**
   * Stands in for the real pipeline (episode_jobs → transcript → AI
   * breakdown). One at a time, mirroring a queued worker.
   */
  const generateTranscription = useCallback(
    (id: string) => {
      if (transcribingId) {
        toast("One transcription at a time. This one's still running.");
        return;
      }
      setTranscribingId(id);
      window.setTimeout(() => {
        patchEpisode(id, { transcribed: true });
        setTranscribingId(null);
        toast.success("Transcript ready. AI breakdown generated.");
      }, TRANSCRIBE_MS);
    },
    [transcribingId, patchEpisode]
  );

  const scheduleMessage = useCallback((id: string, fanName: string) => {
    setScheduledMessageIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast.success(`Scheduled for ${fanName}`, { description: "It goes out with your next batch." });
  }, []);

  const skipMessage = useCallback((id: string) => {
    setSkippedMessageIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  /** Clears BOTH lists, so restoring a scheduled message un-schedules it too. */
  const restoreMessage = useCallback((id: string, fanName: string) => {
    setSkippedMessageIds((prev) => prev.filter((x) => x !== id));
    setScheduledMessageIds((prev) => prev.filter((x) => x !== id));
    toast(`Back in the deck: ${fanName}`);
  }, []);

  const requestIntro = useCallback((id: string, brandName: string) => {
    setRequestedIntroIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast.success(`Intro requested: ${brandName}`, {
      description: "We'll make the introduction and copy you in.",
    });
  }, []);

  const savePage = useCallback(() => {
    setPageDirty(false);
    toast.success("Page changes saved.", { description: "Fans see the new layout on their next visit." });
  }, []);

  return {
    data,
    period, setPeriod,
    guests, setGuestStatus,
    openGuestId, openGuest: setOpenGuestId,
    openGuestOutreach, guestDrawerFocus, clearGuestDrawerFocus,
    startNomination, startedNominationIds,
    sponsors, addSponsor,
    openSponsorId, openSponsor: setOpenSponsorId,
    sponsorReviews, rateSponsor,
    proposalDecisions, decideProposal,
    focusMode, setFocusMode,
    studioSettings, toggleSetting,
    recentSearches, recordSearch,
    connectedPeerIds, connectPeer,
    handledNoticeIds, markNoticeHandled,
    completedAttentionIds, completeAttentionItem,
    integrations, toggleIntegration, requestIntegration,
    memberAccess, accessFor, setMemberAccess,
    fans,
    openFanId, openFan: setOpenFanId,
    exportFansCsv,
    causes, selectedCauseIds, toggleCause, adoptBeneficiary, requestBeneficiary,
    milestones, addMilestone, removeMilestone,
    recordedCauseVideoIds, recordCauseVideo,
    topics, setTopicState,
    openTopicId, openTopic: setOpenTopicId,
    topicSearch, setTopicSearch, topicQuery,
    topicView, setTopicView,
    topicSurfaces, featureTopicOn, unfeatureTopic,
    sections, toggleSection, reorderSection,
    heroTitle, setHeroTitle,
    heroDescription, setHeroDescription,
    socialLinks, addSocialLink, removeSocialLink,
    boostEnabled, setBoostEnabled,
    pledgeEnabled, setPledgeEnabled,
    checklist, toggleChecklist,
    team, inviteTeamMember,
    episodes, pinnedEpisodeId, transcribingId,
    episodeSearch, setEpisodeSearch, episodeQuery,
    toggleEpisodeFeatured, toggleEpisodeHidden, pinEpisode, generateTranscription,
    episodeView, setEpisodeView, openEpisodeId, openEpisode: setOpenEpisodeId,
    guestView, setGuestView, guestSearch, setGuestSearch, guestQuery,
    fanSearch, setFanSearch, fanQuery,
    widgetConnected, setWidgetConnected,
    scheduledMessageIds, skippedMessageIds, scheduleMessage, skipMessage, restoreMessage,
    requestedIntroIds, requestIntro,
    pageDirty, savePage,
  };
}
