import React, { useCallback, useEffect, useMemo, useState } from "react";
import e from "@/components/explore-delphi/explore.module.css";
import s from "./shareCards.module.css";
import { CtaRail, ctaSummary, type CtaScope } from "../../../../../components/admin/shareCards/CtaRail";
import { sliceFor, useCtaDraft } from "../../../../../components/admin/shareCards/useCtaDraft";
import { CandidateCanvas, UnavailableFrame } from "@/components/admin/hub/CandidateCanvas";
import { availability } from "@/lib/share-templates/shared/availability";
import { EntitySearch, type EntityPick } from "./EntitySearch";
import {
  EMPTY_EXTRAS,
  LIVE_MOMENTUM_WINDOW_DAYS,
  findLiveDefaults,
  loadNominationCard,
  loadNominationExtras,
  loadPodcastCard,
  loadSpeakerCard,
  loadSpeakerMomentum,
  type NominationExtras,
} from "@/lib/share-templates/data/liveData";
import { PROD_SNAPSHOT, PROD_SNAPSHOT_TAKEN_AT } from "@/lib/share-templates/fixtures/prodSnapshot";
import { STRESS_VARIANTS } from "@/lib/share-templates/fixtures/stressFixtures";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import {
  CANDIDATE_LABEL,
  type CandidateEntity,
  type CandidateKind,
  type CandidateData,
  type NominationCardData,
  type NominationCatalystData,
  type NominationConfirmedData,
  type NominationEpisodeData,
  type NominationGenericData,
  type NominationInvitationData,
  type NominationJourneyData,
  type NominationQuestionData,
  type NominationPledgeData,
  type NominationPledgeFoundingData,
  type NominationVideoData,
  type NominationVoicesData,
  type PodcastCardData,
  type SpeakerCardData,
  type SpeakerMomentumData,
} from "@/lib/share-templates/shared/types";
import { shareCardVariants } from "@/lib/share-templates/registry";

type Source = "snapshot" | "live" | "stress";

interface Overrides {
  personUrl: string;
  showUrl: string;
  backgroundUrl: string;
}

const NO_OVERRIDES: Overrides = { personUrl: "", showUrl: "", backgroundUrl: "" };

interface EntitySlot<T> {
  /** What was picked (label for the toolbar), or null = the default. */
  label: string | null;
  data: T | null;
  status: "idle" | "loading" | "error";
  error?: string;
}

const idle = <T,>(): EntitySlot<T> => ({ label: null, data: null, status: "idle" });

const WINDOWS = [7, 30, 90] as const;


type Entity = CandidateEntity;

const ENTITY_HEADING: Record<Entity, string> = {
  nomination: "Nominations",
  podcast: "Podcasts",
  speaker: "Speakers",
};

/**
 * Every card family, grouped by the page it is shared from. A family missing
 * here is simply absent from the admin catalog, so a test asserts this covers
 * every kind in CANDIDATE_ENTITY, each under its own entity.
 */
export const CATALOG_KINDS: Array<{ kind: CandidateKind; entity: Entity }> = [
  { kind: "nomination-default", entity: "nomination" },
  { kind: "nomination-milestone", entity: "nomination" },
  { kind: "nomination-voters", entity: "nomination" },
  { kind: "nomination-next-rung", entity: "nomination" },
  { kind: "nomination-to-the-host", entity: "nomination" },
  { kind: "nomination-first-movers", entity: "nomination" },
  { kind: "nomination-rally-poster", entity: "nomination" },
  { kind: "nomination-invitation", entity: "nomination" },
  { kind: "nomination-voices", entity: "nomination" },
  { kind: "nomination-question", entity: "nomination" },
  { kind: "nomination-catalyst", entity: "nomination" },
  { kind: "nomination-generic", entity: "nomination" },
  { kind: "nomination-video", entity: "nomination" },
  { kind: "nomination-journey", entity: "nomination" },
  { kind: "nomination-confirmed", entity: "nomination" },
  { kind: "nomination-episode-live", entity: "nomination" },
  { kind: "nomination-pledge-pot", entity: "nomination" },
  { kind: "nomination-pledge-milestone", entity: "nomination" },
  { kind: "nomination-pledge-backers", entity: "nomination" },
  { kind: "nomination-pledge-backer", entity: "nomination" },
  { kind: "nomination-pledge-founding", entity: "nomination" },
  { kind: "nomination-pledge-cause", entity: "nomination" },
  { kind: "nomination-pledge-figure", entity: "nomination" },
  { kind: "nomination-pledge-pair", entity: "nomination" },
  { kind: "podcast-default", entity: "podcast" },
  { kind: "podcast-leaderboard", entity: "podcast" },
  { kind: "podcast-board", entity: "podcast" },
  { kind: "podcast-wall", entity: "podcast" },
  { kind: "podcast-duel", entity: "podcast" },
  { kind: "podcast-crowd", entity: "podcast" },
  { kind: "podcast-podium", entity: "podcast" },
  { kind: "speaker-default", entity: "speaker" },
  { kind: "speaker-momentum", entity: "speaker" },
  { kind: "speaker-tally", entity: "speaker" },
  { kind: "speaker-tally-centred", entity: "speaker" },
  { kind: "speaker-rooms", entity: "speaker" },
  { kind: "speaker-duel", entity: "speaker" },
  { kind: "speaker-crowd", entity: "speaker" },
  { kind: "speaker-plinth", entity: "speaker" },
];

/**
 * /admin/share-cards (and the admin dashboard's Share Cards tab): every share
 * card the site draws, for nominations, podcasts and speakers, light over dark,
 * drawn from real data. These are the candidate families (lib/canvas-share/
 * candidates) the admin hub, the public share sections and the rally deck all
 * render; the retired HTML templates are not here.
 *
 * DATA SOURCE. "Prod snapshot" renders the six defaults from figures pulled off
 * dlogos.xyz on PROD_SNAPSHOT_TAKEN_AT (see prodSnapshot.ts). "Live (this
 * server)" is what the search reads: on a dev server that is STAGING. Picking
 * an entity replaces that family's data until Reset, in either mode.
 *
 * OVERRIDES are per family and per render: a person photo URL, a show artwork
 * URL, a background photo URL. They exist so a missing or bad photo can be
 * swapped by URL before a card is downloaded, and are the anatomy the hub's
 * Share Cards section reuses (spec §5, D8).
 *
 * THE CTA IS SAVED, NOT PER RENDER: the CTA rail edits the site-wide config
 * (global defaults + one override per template) that every card on the site is
 * drawn with. The catalog previews the rail's unsaved draft, so what is on
 * screen is what Save would ship.
 */
export function ShareCardsCatalog() {
  const [source, setSource] = useState<Source>("snapshot");
  const [windowDays, setWindowDays] = useState<(typeof WINDOWS)[number]>(LIVE_MOMENTUM_WINDOW_DAYS as (typeof WINDOWS)[number]);
  const [nomination, setNomination] = useState<EntitySlot<NominationCardData>>(idle);
  // The picked nomination's live comments / top question / catalyst; null =
  // nothing picked (the snapshot's extras render instead).
  const [nomExtras, setNomExtras] = useState<NominationExtras | null>(null);
  // The generic (composer) card's free text, rendered verbatim.
  const [genericHeadline, setGenericHeadline] = useState(PROD_SNAPSHOT.generic.headline);
  const [genericBody, setGenericBody] = useState(PROD_SNAPSHOT.generic.body ?? "");
  const [podcast, setPodcast] = useState<EntitySlot<PodcastCardData>>(idle);
  const [speaker, setSpeaker] = useState<EntitySlot<{ card: SpeakerCardData; momentum: SpeakerMomentumData }>>(idle);
  const [speakerPick, setSpeakerPick] = useState<Extract<EntityPick, { kind: "speaker" }>["value"] | null>(null);
  const [overrides, setOverrides] = useState<Record<"nomination" | "podcast" | "speaker", Overrides>>({
    nomination: NO_OVERRIDES,
    podcast: NO_OVERRIDES,
    speaker: NO_OVERRIDES,
  });
  // The site-wide CTA config: the saved one, and the rail's draft over it.
  const cta = useCtaDraft();
  const ctaDraft = cta.draft;
  const [railOpen, setRailOpen] = useState(false);
  const [ctaScope, setCtaScope] = useState<CtaScope>("defaults");
  const openCtaFor = (scope: CtaScope) => {
    setCtaScope(scope);
    setRailOpen(true);
  };

  const onPick = useCallback(
    (pick: EntityPick) => {
      const controller = new AbortController();
      if (pick.kind === "nomination") {
        setNomination({ label: `${pick.value.guestName} on ${pick.value.podcastName}`, data: null, status: "loading" });
        setNomExtras(null);
        loadNominationCard(pick.value, controller.signal)
          .then((data) => setNomination({ label: `${data.guest.name} on ${data.podcast.name}`, data, status: "idle" }))
          .catch((err: unknown) => setNomination({ label: pick.value.guestName, data: null, status: "error", error: String(err) }));
        loadNominationExtras(pick.value, controller.signal)
          .then(setNomExtras)
          .catch(() => setNomExtras(EMPTY_EXTRAS));
      } else if (pick.kind === "podcast") {
        setPodcast({ label: pick.value.name, data: null, status: "loading" });
        loadPodcastCard(pick.value, controller.signal)
          .then((data) => setPodcast({ label: pick.value.name, data, status: "idle" }))
          .catch((err: unknown) => setPodcast({ label: pick.value.name, data: null, status: "error", error: String(err) }));
      } else {
        setSpeakerPick(pick.value);
        setSpeaker({ label: pick.value.name, data: null, status: "loading" });
        Promise.all([loadSpeakerCard(pick.value, controller.signal), loadSpeakerMomentum(pick.value, windowDays, controller.signal)])
          .then(([card, momentum]) => setSpeaker({ label: pick.value.name, data: { card, momentum }, status: "idle" }))
          .catch((err: unknown) => setSpeaker({ label: pick.value.name, data: null, status: "error", error: String(err) }));
      }
    },
    [windowDays],
  );

  // Re-measure a picked speaker's momentum when the window changes.
  useEffect(() => {
    if (!speakerPick) return;
    const controller = new AbortController();
    loadSpeakerMomentum(speakerPick, windowDays, controller.signal)
      .then((momentum) => setSpeaker((cur) => (cur.data ? { ...cur, data: { ...cur.data, momentum } } : cur)))
      .catch(() => undefined);
    return () => controller.abort();
    // speakerPick identity is what matters; windowDays is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowDays]);

  // Entering live mode with nothing picked: find this server's own versions of
  // the three default entities (by name, through the same search endpoints) so
  // "Live" never silently shows the prod snapshot. A miss leaves the snapshot
  // in place and says so in the family meta.
  const [liveBoot, setLiveBoot] = useState<"idle" | "loading" | "done" | "failed">("idle");
  useEffect(() => {
    if (source !== "live" || liveBoot !== "idle") return;
    setLiveBoot("loading");
    findLiveDefaults()
      .then((picks) => {
        picks.forEach(onPick);
        setLiveBoot("done");
      })
      .catch(() => setLiveBoot("failed"));
    // onPick is stable per windowDays; the boot runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, liveBoot]);

  const setOverride = (entity: "nomination" | "podcast" | "speaker", field: keyof Overrides, value: string) =>
    setOverrides((cur) => ({ ...cur, [entity]: { ...cur[entity], [field]: value } }));

  // Resolve the six card payloads: picked data wins, else the snapshot (stress
  // mode reads STRESS_VARIANTS directly, see variantsOf).
  const nominationData = useMemo<NominationCardData>(() => {
    const base = (source === "live" && nomination.data) || PROD_SNAPSHOT.nomination;
    const o = overrides.nomination;
    return {
      ...base,
      guest: { ...base.guest, imageUrl: o.personUrl.trim() ? resolvePersonImage(o.personUrl.trim()) : base.guest.imageUrl },
      podcast: { ...base.podcast, imageUrl: o.showUrl.trim() ? resolveShowImage(o.showUrl.trim()) : base.podcast.imageUrl },
    };
  }, [source, nomination.data, overrides.nomination]);

  // The inventory families share the nomination's pair (and its overrides);
  // their extra facts come from the live extras when a nomination is picked,
  // else the prod snapshot. Live mode with no comments/question/catalyst on
  // the picked pair leaves the family withheld — honest, never hollow.
  const pair = useMemo(() => ({ guest: nominationData.guest, podcast: nominationData.podcast }), [nominationData]);
  const live = source === "live" && nomination.data !== null;
  const voicesData = useMemo<NominationVoicesData>(
    () => ({ ...pair, quotes: live ? (nomExtras ?? EMPTY_EXTRAS).quotes : PROD_SNAPSHOT.voices.quotes }),
    [pair, live, nomExtras],
  );
  const questionData = useMemo<NominationQuestionData>(
    () => ({ ...pair, ...(live ? (nomExtras ?? EMPTY_EXTRAS).question : PROD_SNAPSHOT.question) }),
    [pair, live, nomExtras],
  );
  const catalystData = useMemo<NominationCatalystData>(
    () => ({ ...pair, ...(live ? (nomExtras ?? EMPTY_EXTRAS).catalyst : PROD_SNAPSHOT.catalyst) }),
    [pair, live, nomExtras],
  );
  const genericData = useMemo<NominationGenericData>(
    () => ({ ...pair, headline: genericHeadline, body: genericBody.trim() ? genericBody : null }),
    [pair, genericHeadline, genericBody],
  );
  const invitationData = useMemo<NominationInvitationData>(() => pair, [pair]);
  // No live source exists for the outcome facts (no confirmed or published
  // episode, no approved video, no appearance history in the DB): the
  // snapshot withholds them and the stress fixtures render the compositions.
  const confirmedData = useMemo<NominationConfirmedData>(() => ({ ...pair, confirmedOn: PROD_SNAPSHOT.confirmed.confirmedOn }), [pair]);
  const episodeData = useMemo<NominationEpisodeData>(
    () => ({ ...pair, episodeTitle: PROD_SNAPSHOT.episode.episodeTitle, thumbnailUrl: PROD_SNAPSHOT.episode.thumbnailUrl }),
    [pair],
  );
  const videoData = useMemo<NominationVideoData>(
    () => ({ ...pair, thumbnailUrl: PROD_SNAPSHOT.video.thumbnailUrl, fan: PROD_SNAPSHOT.video.fan }),
    [pair],
  );
  const journeyData = useMemo<NominationJourneyData>(() => ({ ...pair, priorShows: PROD_SNAPSHOT.journey.priorShows }), [pair]);

  const podcastData = useMemo<PodcastCardData>(() => {
    const base = (source === "live" && podcast.data) || PROD_SNAPSHOT.podcast;
    const o = overrides.podcast;
    return { ...base, podcast: { ...base.podcast, imageUrl: o.showUrl.trim() ? resolveShowImage(o.showUrl.trim()) : base.podcast.imageUrl } };
  }, [source, podcast.data, overrides.podcast]);

  const speakerData = useMemo<SpeakerCardData>(() => {
    const base = (source === "live" && speaker.data?.card) || PROD_SNAPSHOT.speaker;
    const o = overrides.speaker;
    return { ...base, speaker: { ...base.speaker, imageUrl: o.personUrl.trim() ? resolvePersonImage(o.personUrl.trim()) : base.speaker.imageUrl } };
  }, [source, speaker.data, overrides.speaker]);

  const momentumData = useMemo<SpeakerMomentumData>(() => {
    const base = (source === "live" && speaker.data?.momentum) || PROD_SNAPSHOT.speakerMomentum;
    const o = overrides.speaker;
    return { ...base, speaker: { ...base.speaker, imageUrl: o.personUrl.trim() ? resolvePersonImage(o.personUrl.trim()) : base.speaker.imageUrl } };
  }, [source, speaker.data, overrides.speaker]);

  /**
   * The money families' data. Live and snapshot both resolve to the PROD
   * SNAPSHOT's own pledge position, which on production is NOTHING — pledging
   * is dark behind `pledging-v1`, so there is no pledge to read and the four
   * counting families withhold. Stress mode carries the synthetic positions.
   */
  const pledgeData = useMemo<NominationPledgeData>(() => {
    const base = PROD_SNAPSHOT.pledge;
    const o = overrides.nomination;
    return {
      ...base,
      guest: { ...base.guest, imageUrl: o.personUrl.trim() ? resolvePersonImage(o.personUrl.trim()) : base.guest.imageUrl },
      podcast: { ...base.podcast, imageUrl: o.showUrl.trim() ? resolveShowImage(o.showUrl.trim()) : base.podcast.imageUrl },
    };
  }, [overrides.nomination]);

  const pledgeFoundingData = useMemo<NominationPledgeFoundingData>(() => {
    const base = PROD_SNAPSHOT.pledgeFounding;
    const o = overrides.nomination;
    return {
      ...base,
      guest: { ...base.guest, imageUrl: o.personUrl.trim() ? resolvePersonImage(o.personUrl.trim()) : base.guest.imageUrl },
      podcast: { ...base.podcast, imageUrl: o.showUrl.trim() ? resolveShowImage(o.showUrl.trim()) : base.podcast.imageUrl },
    };
  }, [overrides.nomination]);

  const bg = (entity: "nomination" | "podcast" | "speaker") => {
    const url = overrides[entity].backgroundUrl.trim();
    return url ? resolveShowImage(url) : null;
  };

  // Every render a family shows: one item per source, except stress mode, which
  // renders every synthetic variant so each edge the fixtures exist for is on
  // the page at once (a board of one, a single show, the 47-char name, ...).
  const variantsOf = (kind: CandidateData["kind"]): Array<{ item: CandidateData; variant: string | null }> => {
    if (source !== "stress") {
      switch (kind) {
        case "nomination-default":
          // One family, five sets of words: the stored gd/gc/gt/gr/gh cards.
          // The registry's stored nomination tones, in storage order (gd/gc/gt/gr/gh).
          return shareCardVariants("nomination").map(({ tone, label }) => ({ item: { kind, data: { ...nominationData, tone } }, variant: `${label} tone` }));
        case "nomination-milestone":
          return [{ item: { kind, data: nominationData }, variant: null }];
        case "nomination-voices":
          return [{ item: { kind, data: voicesData }, variant: null }];
        case "nomination-question":
          return [{ item: { kind, data: questionData }, variant: null }];
        case "nomination-catalyst":
          return [{ item: { kind, data: catalystData }, variant: null }];
        case "nomination-generic":
          return [{ item: { kind, data: genericData }, variant: null }];
        case "nomination-invitation":
          return [{ item: { kind, data: invitationData }, variant: null }];
        case "nomination-confirmed":
          return [{ item: { kind, data: confirmedData }, variant: null }];
        case "nomination-episode-live":
          return [{ item: { kind, data: episodeData }, variant: null }];
        case "nomination-video":
          return [{ item: { kind, data: videoData }, variant: null }];
        case "nomination-journey":
          return [{ item: { kind, data: journeyData }, variant: null }];
        case "nomination-voters":
        case "nomination-next-rung":
        case "nomination-to-the-host":
        case "nomination-first-movers":
        case "nomination-rally-poster":
          return [{ item: { kind, data: nominationData }, variant: null }];
        case "nomination-pledge-pot":
        case "nomination-pledge-milestone":
        case "nomination-pledge-backers":
          return [{ item: { kind, data: pledgeData }, variant: null }];
        case "nomination-pledge-founding":
          return [{ item: { kind, data: pledgeFoundingData }, variant: null }];
        case "nomination-pledge-backer":
          return [{ item: { kind, data: PROD_SNAPSHOT.pledgeBacker }, variant: null }];
        case "nomination-pledge-cause":
        case "nomination-pledge-figure":
        case "nomination-pledge-pair":
          return [{ item: { kind, data: PROD_SNAPSHOT.pledgeCard }, variant: null }];
        case "podcast-default":
        case "podcast-leaderboard":
        case "podcast-board":
        case "podcast-wall":
        case "podcast-duel":
        case "podcast-crowd":
        case "podcast-podium":
          return [{ item: { kind, data: podcastData }, variant: null }];
        case "speaker-default":
        case "speaker-tally":
        case "speaker-tally-centred":
        case "speaker-rooms":
        case "speaker-duel":
        case "speaker-crowd":
        case "speaker-plinth":
          return [{ item: { kind, data: speakerData }, variant: null }];
        case "speaker-momentum":
          return [{ item: { kind, data: momentumData }, variant: null }];
      }
    }
    switch (kind) {
      case "nomination-default":
      case "nomination-milestone":
        return STRESS_VARIANTS.nomination.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-voices":
        return STRESS_VARIANTS.voices.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-question":
        return STRESS_VARIANTS.question.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-catalyst":
        return STRESS_VARIANTS.catalyst.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-generic":
        return STRESS_VARIANTS.generic.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-invitation":
        return STRESS_VARIANTS.invitation.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-confirmed":
        return STRESS_VARIANTS.confirmed.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-episode-live":
        return STRESS_VARIANTS.episode.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-video":
        return STRESS_VARIANTS.video.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-journey":
        return STRESS_VARIANTS.journey.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-voters":
      case "nomination-next-rung":
      case "nomination-to-the-host":
      case "nomination-first-movers":
      case "nomination-rally-poster":
        return STRESS_VARIANTS.nomination.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-pledge-pot":
      case "nomination-pledge-milestone":
      case "nomination-pledge-backers":
        return STRESS_VARIANTS.pledge.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-pledge-founding":
        return STRESS_VARIANTS.pledgeFounding.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-pledge-backer":
        return STRESS_VARIANTS.pledgeBacker.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "nomination-pledge-cause":
      case "nomination-pledge-figure":
      case "nomination-pledge-pair":
        return STRESS_VARIANTS.pledgeCard.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "podcast-default":
      case "podcast-leaderboard":
      case "podcast-board":
      case "podcast-wall":
      case "podcast-duel":
      case "podcast-crowd":
      case "podcast-podium":
        return STRESS_VARIANTS.podcast.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "speaker-default":
      case "speaker-tally":
      case "speaker-tally-centred":
      case "speaker-rooms":
      case "speaker-duel":
      case "speaker-crowd":
      case "speaker-plinth":
        return STRESS_VARIANTS.speaker.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
      case "speaker-momentum":
        return STRESS_VARIANTS.speakerMomentum.map((v) => ({ item: { kind, data: v.data }, variant: v.label }));
    }
  };

  const SAYLOR_JRE = "Michael Saylor on The Joe Rogan Experience";
  const fallbackLabel = (kind: CandidateKind, entity: Entity): string =>
    kind === "speaker-momentum"
      ? `Richard Heart (${momentumData.windowDays}-day window)`
      : entity === "nomination"
        ? SAYLOR_JRE
        : entity === "podcast"
          ? "The Joe Rogan Experience"
          : "Michael Saylor";
  const slotOf: Record<Entity, EntitySlot<unknown>> = { nomination, podcast, speaker };
  const families = CATALOG_KINDS.map(({ kind, entity }) => ({ kind, entity, slot: slotOf[entity], fallbackLabel: fallbackLabel(kind, entity) }));

  const resetAll = () => {
    setNomination(idle());
    setNomExtras(null);
    setGenericHeadline(PROD_SNAPSHOT.generic.headline);
    setGenericBody(PROD_SNAPSHOT.generic.body ?? "");
    setPodcast(idle());
    setSpeaker(idle());
    setSpeakerPick(null);
    setOverrides({ nomination: NO_OVERRIDES, podcast: NO_OVERRIDES, speaker: NO_OVERRIDES });
  };

  return (
    <div className={`${e.root} ${s.page}`} data-share-cards-catalog data-rail={railOpen ? "open" : "closed"}>
      <header className={s.head}>
        <div>
          <h1 className={s.title}>Share cards</h1>
          <p className={s.sub}>
            Every share card the site draws, {CATALOG_KINDS.length} families across nominations, podcasts and speakers, in light and dark, 1200×630. The same cards the admin hub,
            the page share sections and the rally deck render. Switch to Live and pick any nomination, podcast or speaker to draw its own.
          </p>
          <nav className={s.jumpNav} aria-label="Jump to">
            {(Object.keys(ENTITY_HEADING) as Entity[]).map((ent) => (
              <a key={ent} className={s.linkBtn} href={`#cards-${ent}`}>
                {ENTITY_HEADING[ent]} ({CATALOG_KINDS.filter((c) => c.entity === ent).length})
              </a>
            ))}
          </nav>
        </div>
      </header>

      <p className={s.notes}>
        <b>Data.</b> The defaults are a prod snapshot pulled {PROD_SNAPSHOT_TAKEN_AT} (Michael Saylor on The Joe Rogan Experience 333 votes; JRE 218 guests nominated, top 3 Richard Heart 1,186 /
        Lily Tang Williams 890 / Michael Saylor 333; Saylor across 7 shows 403 votes; Richard Heart 1,208 votes in the last 90 days). The search reads <b>this server&apos;s</b> data, which on a
        dev server is <b>staging</b>, so numbers and photos differ from dlogos.xyz. Every count on a card is an endpoint&apos;s number or absent; no card invents one.
      </p>

      <div className={s.toolbar} data-testid="toolbar">
        <div className={s.seg} role="group" aria-label="Data source">
          <button type="button" className={s.segBtn} aria-pressed={source === "snapshot"} onClick={() => setSource("snapshot")}>
            Prod snapshot
          </button>
          <button type="button" className={s.segBtn} aria-pressed={source === "live"} onClick={() => setSource("live")}>
            Live (this server)
          </button>
          <button type="button" className={s.segBtn} aria-pressed={source === "stress"} onClick={() => setSource("stress")}>
            Stress fixtures
          </button>
        </div>
        {source === "live" && <EntitySearch onPick={onPick} />}
        {source === "live" && (
          <label className={s.picked}>
            Momentum window
            <select value={windowDays} onChange={(ev) => setWindowDays(Number(ev.target.value) as (typeof WINDOWS)[number])} aria-label="Momentum window in days">
              {WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {w} days
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className={s.ctaChip} data-testid="cta-defaults" onClick={() => openCtaFor("defaults")}>
          CTA defaults: <b>{ctaSummary("nomination-default", { defaults: ctaDraft.defaults, templates: {} })}</b>
        </button>
        <div className={s.picked}>
          {nomination.label && (
            <span>
              Nomination: <b>{nomination.label}</b>
              {nomination.status === "loading" ? " (loading…)" : nomination.status === "error" ? " (failed)" : ""}
            </span>
          )}
          {podcast.label && (
            <span>
              Podcast: <b>{podcast.label}</b>
              {podcast.status === "loading" ? " (loading…)" : podcast.status === "error" ? " (failed)" : ""}
            </span>
          )}
          {speaker.label && (
            <span>
              Speaker: <b>{speaker.label}</b>
              {speaker.status === "loading" ? " (loading…)" : speaker.status === "error" ? " (failed)" : ""}
            </span>
          )}
          {(nomination.label || podcast.label || speaker.label || Object.values(overrides).some((o) => o.personUrl || o.showUrl || o.backgroundUrl)) && (
            <button type="button" className={s.linkBtn} onClick={resetAll}>
              Reset to defaults
            </button>
          )}
        </div>
      </div>

      {families.map(({ kind, entity, slot, fallbackLabel }, i) => {
        const showOverrides = i === 0 || families[i - 1].entity !== entity; // once per entity, above its first family
        const variants = variantsOf(kind);
        return (
          <React.Fragment key={kind}>
          {showOverrides && (
            <h2 id={`cards-${entity}`} className={s.groupTitle}>
              {ENTITY_HEADING[entity]}
            </h2>
          )}
          <section className={s.family} data-family={kind}>
            <div className={s.familyHead}>
              <h3 className={s.familyTitle}>{CANDIDATE_LABEL[kind]}</h3>
              <button
                type="button"
                className={s.ctaChip}
                data-own={ctaDraft.templates[kind] ? "true" : undefined}
                aria-label={`Edit the CTA for ${CANDIDATE_LABEL[kind]}`}
                onClick={() => openCtaFor(kind)}
              >
                CTA: <b>{ctaSummary(kind, ctaDraft)}</b>
              </button>
              <span className={s.familyMeta}>
                {source === "stress"
                  ? `synthetic edge cases (${variants.length})`
                  : source === "live" && slot.data
                  ? `${slot.label} · live (this server)`
                  : source === "live" && slot.status === "loading"
                    ? `${slot.label ?? fallbackLabel} · loading…`
                    : source === "live" && (slot.status === "error" || liveBoot === "failed")
                      ? `${fallbackLabel} · prod snapshot (live lookup failed)`
                      : `${fallbackLabel} · prod snapshot`}
              </span>
            </div>
            {showOverrides && (
              <div className={s.overrides} style={{ marginBottom: 12 }}>
                {entity !== "podcast" && (
                  <label className={s.field}>
                    {entity === "speaker" ? "Speaker photo URL (override)" : "Guest photo URL (override)"}
                    <input
                      type="url"
                      placeholder="https://…"
                      value={overrides[entity].personUrl}
                      onChange={(ev) => setOverride(entity, "personUrl", ev.target.value)}
                    />
                  </label>
                )}
                {entity !== "speaker" && (
                  <label className={s.field}>
                    Podcast art URL (override)
                    <input type="url" placeholder="https://…" value={overrides[entity].showUrl} onChange={(ev) => setOverride(entity, "showUrl", ev.target.value)} />
                  </label>
                )}
                {entity === "nomination" && (
                  <>
                    <label className={s.field}>
                      Generic card headline (verbatim)
                      <input type="text" value={genericHeadline} maxLength={160} onChange={(ev) => setGenericHeadline(ev.target.value)} aria-label="Generic card headline" />
                    </label>
                    <label className={s.field}>
                      Generic card body (verbatim)
                      <input type="text" value={genericBody} maxLength={240} onChange={(ev) => setGenericBody(ev.target.value)} aria-label="Generic card body" />
                    </label>
                  </>
                )}
                <label className={s.field}>
                  Background photo URL (override, under a paper scrim)
                  <input
                    type="url"
                    placeholder="https://…"
                    value={overrides[entity].backgroundUrl}
                    onChange={(ev) => setOverride(entity, "backgroundUrl", ev.target.value)}
                  />
                </label>
              </div>
            )}
            {variants.map(({ item, variant }, vi) => {
              // The hub asks the same question before it renders: a family
              // withheld for this data is shown greyed with its reason.
              const offer = availability(item.kind, item.data);
              return (
                <div key={vi} className={s.variant} data-variant={vi}>
                  {variant && <p className={s.variantLabel}>{variant}</p>}
                  <div className={s.pairGrid}>
                    {(["light", "dark"] as const).map((theme) =>
                      offer.available ? (
                        <CandidateCanvas
                          key={theme}
                          item={item}
                          theme={theme}
                          backgroundUrl={bg(entity)}
                          ctaConfig={cta.preview ? sliceFor(item.kind, cta.preview) : undefined}
                          fileStem={variant ? `${item.kind}-stress-${vi + 1}` : item.kind}
                        />
                      ) : (
                        <UnavailableFrame key={theme} kind={item.kind} theme={theme} reason={offer.reason ?? "Not offered"} />
                      ),
                    )}
                  </div>
                </div>
              );
            })}
          </section>
          </React.Fragment>
        );
      })}
      <CtaRail
        open={railOpen}
        onOpenChange={setRailOpen}
        scope={ctaScope}
        onScopeChange={setCtaScope}
        templates={CATALOG_KINDS.map((c) => c.kind)}
        draft={ctaDraft}
        onDraftChange={cta.setDraft}
        status={cta.status}
        dirty={cta.dirty}
        saving={cta.saving}
        canSave={cta.canSave}
        onSave={cta.save}
        onDiscard={cta.discard}
      />
    </div>
  );
}
