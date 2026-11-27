import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { useQuery } from "@tanstack/react-query";
import { Calendar, Check, ExternalLink, Mail, X } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { podcasterClaimKeys } from "@/lib/queryKeys";
import { imageUrlOr } from "@/lib/images/renderable";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { toast } from "@/components/ui/use-toast";
import s from "@/components/explore-delphi/explore.module.css";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import p from "@/app/_shared/styles/podcasters.module.css";
import { CLAIM_COPY, TEAM_MEMBER } from "./data";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_MAX = 768;
const subscribeResize = (onChange: () => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};
// Nothing to subscribe to: the value only differs between the server (and hydration) and the client.
const subscribeNever = () => () => {};

async function topicCount(podcastId: string, type: "statement" | "question"): Promise<number> {
  const res = await fetch(`/api/v2/topics?podcast_id=${podcastId}&type=${type}&limit=1`);
  if (!res.ok) return 0;
  const json = await res.json();
  return json?.data?.pagination?.total_count ?? 0;
}

/**
 * The show's real fan activity, if it has any. Renders nothing while loading
 * and nothing at zero: a claim page telling a host "0 votes, 0 questions" is
 * an argument against claiming, and an empty row reads as a broken widget.
 */
function PodcastActivity({ podcastId }: { podcastId: string }) {
  const { count: votes, isLoading: votesLoading } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
    distinct_podcast: false,
    distinct_x_handle: false,
    distinct_voter: false,
  });

  const topics = useQuery({
    queryKey: podcasterClaimKeys.topicCounts(podcastId),
    queryFn: async () => {
      const [statements, questions] = await Promise.all([
        topicCount(podcastId, "statement"),
        topicCount(podcastId, "question"),
      ]);
      return { statements, questions };
    },
    staleTime: 60_000,
  });

  if (votesLoading || topics.isLoading) return null;

  const rows = [
    votes > 0 && { key: "votes", value: votes, label: "fan votes" },
    (topics.data?.statements ?? 0) > 0 && {
      key: "topics",
      value: topics.data!.statements,
      label: "topic suggestions",
    },
    (topics.data?.questions ?? 0) > 0 && {
      key: "questions",
      value: topics.data!.questions,
      label: "questions",
    },
  ].filter(Boolean) as { key: string; value: number; label: string }[];

  if (rows.length === 0) return null;

  return (
    <div className={p.modalActivity}>
      <div className={p.modalActivityHead}>Your listeners are already on dLogos.</div>
      <div className={p.modalActivityRow}>
        {rows.map((row) => (
          <div key={row.key} className={p.modalActivityItem}>
            <span className={p.modalActivityN}>{row.value.toLocaleString("en-US")}</span>
            <span className={p.modalActivityL}>{row.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Where the modal is mounted. It decides two things: whether "View your podcast
 * page" is offered (pointless when the host is already on that page) and the
 * `surface` stamped on the claim analytics, so /podcasters and the podcast page
 * banner stay one PostHog series with one breakdown key.
 */
export type ClaimModalMount = "podcasters" | "podcast_page";

const ANALYTICS_SURFACE: Record<ClaimModalMount, string> = {
  podcasters: "claim_modal",
  podcast_page: "podcast_page_banner",
};

/**
 * THE claim modal, in the delphi register: the show, its real fan activity,
 * Brian's Cal embed, and an email fallback. Mounted by /podcasters (show search)
 * and by the podcast page's V3ClaimBanner; token-driven so it reads correctly in
 * both themes wherever it portals.
 */
export function ClaimModal({
  podcast,
  onClose,
  mountedOn = "podcasters",
}: {
  podcast: Podcast;
  onClose: () => void;
  mountedOn?: ClaimModalMount;
}) {
  const router = useRouter();
  const surface = ANALYTICS_SURFACE[mountedOn];
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const isMobile = useSyncExternalStore(subscribeResize, () => window.innerWidth < MOBILE_MAX, () => false);
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  // Cal's iframe cannot read our tokens, so it is told the theme explicitly; read once on the
  // client (the class is client state, g116). Nothing renders before mount, so SSR and client agree.
  const [isDark] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
  );

  // Lock the page behind the modal, and restore the exact scroll position on
  // close (position:fixed on <body> otherwise jumps the reader to the top).
  useEffect(() => {
    const y = window.scrollY;
    const { body } = document;
    body.style.position = "fixed";
    body.style.top = `-${y}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.classList.add("modal-open");
    return () => {
      body.style.position = "";
      body.style.top = "";
      body.style.width = "";
      body.style.overflow = "";
      body.classList.remove("modal-open");
      window.scrollTo(0, y);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submitEmail = async () => {
    const trimmed = email.trim();
    if (!trimmed) return;
    if (!EMAIL_RE.test(trimmed)) {
      toast({
        title: "Invalid email",
        description: "Please enter a valid email address.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v2/feedbacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: 5,
          comment: `Podcast claim inquiry for "${podcast.name}". Contact email: ${trimmed}`,
          pageUrl: window.location.href,
          userAgent: window.navigator.userAgent,
        }),
      });
      if (!res.ok) throw new Error(`claim_submit_failed_${res.status}`);
      captureEvent(ANALYTICS_EVENTS.podcasters.claimSubmitted, {
        podcast_name: podcast.name,
        podcast_slug: podcast.slug,
        method: "email",
        surface,
      });
      setSubmitted(true);
    } catch {
      toast({
        title: "Could not send that",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted) return null;

  const calUrl = `${TEAM_MEMBER.calUrl}?embed=true&layout=month_view&theme=${isDark ? "dark" : "light"}`;

  return createPortal(
    <div
      className={`${s.root} ${p.modalScrim}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Claim ${podcast.name || "your podcast"}`}
      onClick={onClose}
    >
      <div className={p.modal} onClick={(e) => e.stopPropagation()}>
        <div className={p.modalHead}>
          <h2 className={p.modalTitle}>Claim your podcast</h2>
          <button type="button" className={p.modalClose} onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className={p.modalBody}>
          <p className={p.modalLead}>{CLAIM_COPY.why}</p>

          <div className={p.modalPod}>
            <span className={p.modalPodArt}>
              <ShowMark
                name={podcast.name || "Podcast"}
                image={podcast.image_url ? imageUrlOr(podcast.image_url) : null}
              />
            </span>
            <div>
              <div className={p.modalPodName}>{podcast.name}</div>
              <div className={p.modalPodMeta}>Your podcast on dLogos</div>
            </div>
          </div>

          <PodcastActivity podcastId={podcast.id} />

          {mountedOn !== "podcast_page" && (
            <>
              <button
                type="button"
                className={p.modalLink}
                onClick={() => {
                  onClose();
                  router.push(`/podcasts/${podcast.slug}`);
                }}
              >
                <ExternalLink className={p.modalLinkIcon} size={18} aria-hidden="true" />
                <span>
                  <span className={p.modalLinkTitle}>View your podcast page</span>
                  <span className={p.modalLinkSub}>See nominations, votes, and fan activity</span>
                </span>
              </button>

              <div className={p.modalRule}>or get started with us</div>
            </>
          )}

          <div className={p.modalPerson}>
            <span className={p.modalPersonMark}>
              <PersonMark name={TEAM_MEMBER.name} image={TEAM_MEMBER.imageUrl} />
            </span>
            <div>
              <div className={p.modalPersonName}>{TEAM_MEMBER.name}</div>
              <div className={p.modalPersonRole}>{TEAM_MEMBER.role} at dLogos</div>
            </div>
          </div>

          <div>
            <div className={p.modalFieldHead}>
              <Calendar className={p.modalFieldIcon} size={16} aria-hidden="true" />
              Book a call
            </div>
            {isMobile ? (
              <a
                href={TEAM_MEMBER.calUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={s.btnPrimary}
                style={{ width: "100%" }}
                onClick={() =>
                  captureEvent(ANALYTICS_EVENTS.podcasters.bookDemo, { surface })
                }
              >
                Schedule a 30-minute call
              </a>
            ) : (
              <iframe
                src={calUrl}
                className={p.modalCal}
                loading="lazy"
                title={`Book a call with ${TEAM_MEMBER.name}`}
                onLoad={() =>
                  captureEvent(ANALYTICS_EVENTS.podcasters.bookDemo, { surface })
                }
              />
            )}
          </div>

          <div className={p.modalRule}>or</div>

          <div>
            <div className={p.modalFieldHead}>
              <Mail className={p.modalFieldIcon} size={16} aria-hidden="true" />
              Leave your email
            </div>
            {submitted ? (
              <p className={p.modalDone}>
                <Check size={17} aria-hidden="true" />
                We will be in touch.
              </p>
            ) : (
              <div className={p.modalEmailRow}>
                <input
                  type="email"
                  className={p.modalEmailInput}
                  placeholder="you@example.com"
                  aria-label="Your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitEmail()}
                />
                <button
                  type="button"
                  className={s.btnPrimary}
                  onClick={submitEmail}
                  disabled={submitting || !email.trim()}
                >
                  {submitting ? "Sending" : "Send"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default ClaimModal;
