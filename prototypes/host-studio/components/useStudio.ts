import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { fansToCsv, moveSection, rankFans, sortEpisodesForDisplay } from "./studioLogic";
import type {
  ChecklistItem, EpisodeRow, FanRow, GuestRequest, GuestStatus, Milestone,
  PageSection, SocialLink, StatPeriod, StudioData, TeamMember, TopicRow,
} from "./types";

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

  /** Ranked by fanScore. Memoized so row order can't churn between renders. */
  fans: FanRow[];
  openFanId: string | null;
  openFan(id: string | null): void;
  exportFansCsv(): void;

  selectedCauseIds: string[];
  toggleCause(id: string): void;

  milestones: Milestone[];
  addMilestone(thresholdCents: number, reward: string): void;
  removeMilestone(id: string): void;

  topics: TopicRow[];
  setTopicState(id: string, s: TopicRow["state"]): void;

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
  pinnedEpisodeId: string | null;
  transcribingId: string | null;
  toggleEpisodeFeatured(id: string): void;
  toggleEpisodeHidden(id: string): void;
  pinEpisode(id: string): void;
  generateTranscription(id: string): void;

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

  const [openFanId, setOpenFanId] = useState<string | null>(null);

  const [selectedCauseIds, setSelectedCauseIds] = useState<string[]>(data.selectedCauseIds);
  const [milestones, setMilestones] = useState<Milestone[]>(data.milestones);
  const [topics, setTopics] = useState<TopicRow[]>(data.topics);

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
  const [episodeRows, setEpisodeRows] = useState<EpisodeRow[]>(data.episodes);
  const [pinnedEpisodeId, setPinnedEpisodeId] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);

  // Monotonic counters rather than Math.random(): a random id generated during
  // render would differ between server and client (team gotcha g19).
  const idSeq = useRef(0);
  const nextId = useCallback((prefix: string) => `${prefix}-${++idSeq.current}`, []);

  const fans = useMemo(() => rankFans(data.fans), [data.fans]);
  const episodes = useMemo(
    () => sortEpisodesForDisplay(episodeRows, pinnedEpisodeId),
    [episodeRows, pinnedEpisodeId]
  );

  const setGuestStatus = useCallback((id: string, status: GuestStatus) => {
    setGuests((prev) => prev.map((g) => (g.id === id ? { ...g, status } : g)));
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

  const addMilestone = useCallback(
    (thresholdCents: number, reward: string) => {
      if (thresholdCents < MIN_MILESTONE_CENTS || !reward.trim()) return;
      setMilestones((prev) =>
        [...prev, { id: nextId("m"), thresholdCents, reward: reward.trim() }].sort(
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

  const setTopicState = useCallback((id: string, state: TopicRow["state"]) => {
    setTopics((prev) => prev.map((t) => (t.id === id ? { ...t, state } : t)));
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
    fans,
    openFanId, openFan: setOpenFanId,
    exportFansCsv,
    selectedCauseIds, toggleCause,
    milestones, addMilestone, removeMilestone,
    topics, setTopicState,
    sections, toggleSection, reorderSection,
    heroTitle, setHeroTitle,
    heroDescription, setHeroDescription,
    socialLinks, addSocialLink, removeSocialLink,
    boostEnabled, setBoostEnabled,
    pledgeEnabled, setPledgeEnabled,
    checklist, toggleChecklist,
    team, inviteTeamMember,
    episodes, pinnedEpisodeId, transcribingId,
    toggleEpisodeFeatured, toggleEpisodeHidden, pinEpisode, generateTranscription,
    requestedIntroIds, requestIntro,
    pageDirty, savePage,
  };
}
